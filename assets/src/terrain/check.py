"""Checks for the baked terrain textures: size, seams, half-shifted wrap step, palette, amber, value floor, ripples, joints, pit normal, memory.

nix-shell --run "blender -b --factory-startup --python-exit-code 1 --python assets/src/terrain/check.py -- <texture dir>"
nix-shell --run "blender -b --factory-startup --python-exit-code 1 --python assets/src/terrain/check.py -- --selftest <texture dir>"

Exit status is non-zero when any check fails. --selftest breaks copies of real textures on purpose and exits non-zero
when a check does not catch its breakage.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import check_composite
import check_composite_variants
import check_glint
import check_memory
import check_normal
import check_pixels
import palette
import pngio


def texture_failures(name, pixels):
    failures = check_pixels.check_size(name, pixels) + check_pixels.check_wrap_step(name, pixels)
    if name == "pit-normal":
        return failures + check_normal.check_pit_normal(pixels)
    return failures + check_pixels.check_seams(name, pixels) + check_pixels.albedo_failures(name, pixels)


def load(directory):
    paths = {name: os.path.join(directory, f"{name}.png") for name in {**palette.SIZES, **palette.GLINT_SIZES}}
    missing = [name for name, path in paths.items() if not os.path.exists(path)]
    if missing:
        raise SystemExit(f"missing textures: {missing}")
    return paths, {name: pngio.read_png(path) for name, path in paths.items()}


def terrain_images(images):
    return {name: pixels for name, pixels in images.items() if name in palette.SIZES}


def check_all(paths, images):
    failures = []
    for name, pixels in terrain_images(images).items():
        failures += texture_failures(name, pixels)
    return failures + check_glint.glint_failures(images) + check_composite.composite_failures(images) + check_memory.memory_report(paths)


def quiet(call, *args):
    stdout, sys.stdout = sys.stdout, open(os.devnull, "w")
    try:
        return call(*args)
    finally:
        sys.stdout.close()
        sys.stdout = stdout


def clipped(values):
    return np.clip(values, 0, 255).astype(np.uint8)


def resampled(pixels, factor):
    index = (np.arange(pixels.shape[0]) * factor).astype(int)
    return pixels[index][:, index]


def amber_patch(pixels):
    patched = pixels.copy()
    patched[100:103, 100:103] = (0xDF, 0x80, 0x20)
    return patched


def faded_relief(pit, factor):
    normal = check_normal.decode(pit)
    normal[..., :2] *= factor
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    return clipped((normal + 1.0) * 127.5 + 0.5)


def normal_variants(images):
    pit = images["pit-normal"]
    green_flipped = pit.copy()
    green_flipped[..., 1] = 255 - pit[..., 1]
    weak = faded_relief(pit, 0.1)
    return {
        "pit normal with flipped green": ("pit-normal", green_flipped),
        "pit normal scaled by 0.9 (not periodic)": ("pit-normal", resampled(pit, 0.9)),
        "pit normal relief faded to a tenth": ("pit-normal", weak),
    }


def albedo_variants(images):
    ramp = np.linspace(0, 40, 512, dtype=np.float32)[None, :, None]
    amber = images["sand-open"].astype(np.float32) * np.array([1.0, 0.62, 0.2])
    noisy = np.random.default_rng(0).integers(0, 256, images["rock-scree"].shape, dtype=np.uint8)
    black = images["rock-scree"].copy()
    black[200:210, 200:210] = 0
    return {
        "seam (brightness gradient across the repeat)": ("sand-open", clipped(images["sand-open"] + ramp)),
        "amber tint": ("sand-open", clipped(amber)),
        "single 3x3 amber patch": ("sand-open", amber_patch(images["sand-open"])),
        "black patch under the value floor": ("rock-scree", black),
        "wrong size": ("rock-scree", images["rock-scree"][:256, :256]),
        "ripples on packed sand": ("sand-packed", images["sand-open"]),
        "joints off the tile line": ("slab", np.roll(images["slab"], 137, axis=1)),
        "white noise (palette)": ("rock-scree", noisy),
    }


def selftest(images):
    missed = []
    for label, (name, pixels) in {**albedo_variants(images), **normal_variants(images)}.items():
        failures = quiet(texture_failures, name, pixels)
        print(f"SELFTEST {label}: {'caught' if failures else 'MISSED'} {failures[:2]}")
        if not failures:
            missed.append(label)
    return missed


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    paths, images = load(os.path.abspath(args[-1]))
    if "--selftest" in args:
        missed = selftest(images) + check_glint.selftest(images, quiet) + check_composite_variants.selftest(images, quiet)
        print("SELFTEST " + ("FAIL: " + ", ".join(missed) if missed else "OK: every breakage was caught"))
        raise SystemExit(1 if missed else 0)
    failures = check_all(paths, images)
    print("CHECK " + ("FAIL: " + "; ".join(failures) if failures else "OK"))
    raise SystemExit(1 if failures else 0)


if __name__ == "__main__":
    main()
