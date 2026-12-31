"""Checks for the baked terrain textures: size, seams, 3x3 tiling, palette, no amber, ripple spacing, joints, memory.

nix-shell --run "blender -b --factory-startup --python assets/src/terrain/check.py -- <texture dir>"
nix-shell --run "blender -b --factory-startup --python assets/src/terrain/check.py -- --selftest <texture dir>"

Exit status is non-zero when any check fails. --selftest breaks copies of real textures on purpose and exits non-zero
when a check does not catch its breakage.
"""

import colorsys
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import palette
import pngio

SEAM_LOCAL_RATIO = 1.5
SEAM_FLOOR = 1.0
MEAN_TOLERANCE = 4
AMBER_HUE = (22.0, 38.0)
AMBER_MIN_SATURATION = 0.7
MAX_SATURATION = 0.6
DISK_BUDGET_BYTES = 7 * 1024 * 1024
GPU_BUDGET_BYTES = 12 * 1024 * 1024
GLINT_RESERVE_BYTES = 1024 * 1024 * 4 * 4 // 3
RIPPLE_CYCLES = {"sand-open": (26, 28), "sand-dune": (7, 9)}
RIPPLE_FREE = ("sand-packed", "sand-pan")
RIPPLE_FREE_PROMINENCE = 12.0
RIPPLE_BAND_START = 12
JOINT_LUMA_LIMIT = 0.12


def luma(pixels):
    return (pixels[..., 0] * 0.2126 + pixels[..., 1] * 0.7152 + pixels[..., 2] * 0.0722) / 255.0


def seam_report(pixels):
    wide = pixels.astype(np.int16)
    report = {}
    for label, axis in (("x", 1), ("y", 0)):
        moved = np.moveaxis(wide, axis, 0)
        steps = np.abs(np.diff(moved, axis=0)).mean(axis=(1, 2))
        wrap = np.abs(moved[0] - moved[-1]).mean()
        local = max(steps[0], steps[-1])
        report[label] = (wrap, local, steps.mean())
    return report


def check_seams(name, pixels):
    failures = []
    for label, (wrap, local, mean) in seam_report(pixels).items():
        print(f"SEAM {name} {label}: wrap delta {wrap:.2f} | next to the edge {local:.2f} | interior mean {mean:.2f}")
        if wrap > SEAM_LOCAL_RATIO * local + SEAM_FLOOR:
            failures.append(f"{name}: seam on {label} axis")
    return failures


def junction_excess(tiled, axis, cut):
    moved = np.moveaxis(tiled, axis, 0)
    pair = lambda k: np.abs(moved[k] - moved[k - 1]).mean()
    return pair(cut) - SEAM_LOCAL_RATIO * max(pair(cut - 1), pair(cut + 1))


def check_tiling(name, pixels):
    tiled = np.tile(pixels, (3, 3, 1)).astype(np.int16)
    size = pixels.shape[0]
    excess = [junction_excess(tiled, axis, cut) for axis in (0, 1) for cut in (size, 2 * size)]
    print(f"TILING {name} 3x3: four junctions, worst excess over the local delta {max(excess):.2f}")
    return [] if max(excess) <= SEAM_FLOOR else [f"{name}: 3x3 tiling junction"]


def saturation_hue(pixels):
    flat = pixels.reshape(-1, 3)[:: max(1, pixels.shape[0] * pixels.shape[1] // 20000)] / 255.0
    return np.array([colorsys.rgb_to_hsv(*pixel) for pixel in flat])


def check_palette(name, pixels, codes):
    base = np.array(palette.hex_to_srgb(codes[0])) * 255.0
    mean = pixels.reshape(-1, 3).mean(axis=0)
    drift = np.abs(mean - base).max()
    low, high = np.percentile(luma(pixels), [1, 99])
    hsv = saturation_hue(pixels)
    hue = hsv[:, 0] * 360.0
    amber = ((hue >= AMBER_HUE[0]) & (hue <= AMBER_HUE[1]) & (hsv[:, 1] >= AMBER_MIN_SATURATION) & (hsv[:, 2] >= 0.6)).sum()
    print(f"PALETTE {name}: mean {mean.round(1).tolist()} base {base.round(1).tolist()} drift {drift:.1f} luma p1 {low:.3f} p99 {high:.3f} max sat {hsv[:, 1].max():.2f} amber {amber}")
    failures = []
    if drift > MEAN_TOLERANCE:
        failures.append(f"{name}: mean colour off the base hex by {drift:.1f}")
    if amber or hsv[:, 1].max() > MAX_SATURATION:
        failures.append(f"{name}: amber or oversaturated pixels")
    return failures


def column_spectrum(pixels):
    profile = luma(pixels).mean(axis=0)
    return np.abs(np.fft.rfft(profile - profile.mean()))[1:80]


def ripple_band(spectrum, name):
    return spectrum if name in RIPPLE_CYCLES else spectrum[RIPPLE_BAND_START:]


def check_ripples(name, pixels):
    spectrum = ripple_band(column_spectrum(pixels), name)
    peak = int(spectrum.argmax()) + (1 if name in RIPPLE_CYCLES else RIPPLE_BAND_START + 1)
    prominence = spectrum.max() / np.median(spectrum)
    print(f"RIPPLE {name}: dominant {peak} cycles per repeat, prominence {prominence:.1f}")
    if name in RIPPLE_CYCLES:
        low, high = RIPPLE_CYCLES[name]
        return [] if low <= peak <= high else [f"{name}: ripple cycles {peak} outside {low}-{high}"]
    return [] if prominence < RIPPLE_FREE_PROMINENCE else [f"{name}: unexpected ripple peak"]


def check_joints(name, pixels):
    size = pixels.shape[0]
    columns = luma(pixels).mean(axis=0)
    band = [(-2 + offset) % size for offset in range(5)]
    mid = [(size // 2 - 2 + offset) for offset in range(5)]
    joint_luma = (palette.hex_to_srgb(palette.SLAB[1])[0] * 0.2126 + palette.hex_to_srgb(palette.SLAB[1])[1] * 0.7152 + palette.hex_to_srgb(palette.SLAB[1])[2] * 0.0722)
    found = (columns[band].mean(), columns[mid].mean())
    print(f"JOINT {name}: tile-line column luma {found[0]:.3f} and {found[1]:.3f}, joint hex luma {joint_luma:.3f}, surface {columns.mean():.3f}")
    return [] if max(abs(value - joint_luma) for value in found) <= JOINT_LUMA_LIMIT else [f"{name}: joints are not on the tile lines"]


def check_size(name, pixels):
    height, width, channels = pixels.shape
    ok = height == width == palette.SIZES[name] and channels == 3
    return [] if ok else [f"{name}: size {width}x{height}x{channels}, expected {palette.SIZES[name]} square RGB"]


def memory_report(paths):
    disk = sum(os.path.getsize(path) for path in paths.values())
    rgba = sum(palette.SIZES[n] ** 2 * 4 * 4 // 3 for n in paths)
    block = sum(palette.SIZES[n] ** 2 * 4 // 3 for n in paths)
    for name, path in paths.items():
        print(f"SIZE {name}: {os.path.getsize(path)} bytes on disk")
    print(f"MEMORY disk {disk / 1e6:.2f} MB; GPU RGBA8 with mips {rgba / 1e6:.2f} MB; GPU BC7 with mips {block / 1e6:.2f} MB")
    failures = []
    if disk > DISK_BUDGET_BYTES:
        failures.append(f"disk total {disk} over {DISK_BUDGET_BYTES}")
    if block + GLINT_RESERVE_BYTES > GPU_BUDGET_BYTES:
        failures.append("compressed GPU total with the glint reserve is over 12 MB")
    return failures


def load(directory):
    paths = {name: os.path.join(directory, f"{name}.png") for name in palette.SIZES}
    missing = [name for name, path in paths.items() if not os.path.exists(path)]
    if missing:
        raise SystemExit(f"missing textures: {missing}")
    return paths, {name: pngio.read_png(path) for name, path in paths.items()}


def check_all(paths, images):
    failures = []
    for name, pixels in images.items():
        failures += check_size(name, pixels)
        failures += check_seams(name, pixels)
        failures += check_tiling(name, pixels)
        if name in palette.PALETTES:
            failures += check_palette(name, pixels, palette.PALETTES[name])
        if name.startswith("sand"):
            failures += check_ripples(name, pixels)
    failures += check_joints("slab", images["slab"])
    return failures + memory_report(paths)


def quiet(call):
    stdout, sys.stdout = sys.stdout, open(os.devnull, "w")
    try:
        return call()
    finally:
        sys.stdout.close()
        sys.stdout = stdout


def broken_variants(images):
    amber = images["sand-open"].astype(np.float32) * np.array([1.0, 0.62, 0.2])
    ramp = np.linspace(0, 40, 512, dtype=np.float32)[None, :, None]
    gradient = np.clip(images["sand-open"] + ramp, 0, 255).astype(np.uint8)
    noisy = np.random.default_rng(0).integers(0, 256, images["rock-scree"].shape, dtype=np.uint8)
    return {
        "seam (brightness gradient across the repeat)": ("sand-open", gradient),
        "amber tint": ("sand-open", np.clip(amber, 0, 255).astype(np.uint8)),
        "wrong size": ("rock-scree", images["rock-scree"][:256, :256]),
        "ripples on packed sand": ("sand-packed", images["sand-open"]),
        "joints off the tile line": ("slab", np.roll(images["slab"], 137, axis=1)),
        "white noise (palette)": ("rock-scree", noisy),
    }


def selftest(images):
    missed = []
    for label, (name, pixels) in broken_variants(images).items():
        failures = quiet(lambda: single_texture_failures(name, pixels))
        print(f"SELFTEST {label}: {'caught' if failures else 'MISSED'} {failures[:2]}")
        if not failures:
            missed.append(label)
    return missed


def single_texture_failures(name, pixels):
    failures = check_size(name, pixels) + check_seams(name, pixels) + check_tiling(name, pixels)
    if name in palette.PALETTES:
        failures += check_palette(name, pixels, palette.PALETTES[name])
    if name.startswith("sand"):
        failures += check_ripples(name, pixels)
    if name == "slab":
        failures += check_joints(name, pixels)
    return failures


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    directory = os.path.abspath(args[-1])
    paths, images = load(directory)
    if "--selftest" in args:
        missed = selftest(images)
        print("SELFTEST " + ("FAIL: " + ", ".join(missed) if missed else "OK: every breakage was caught"))
        raise SystemExit(1 if missed else 0)
    failures = check_all(paths, images)
    print("CHECK " + ("FAIL: " + "; ".join(failures) if failures else "OK"))
    raise SystemExit(1 if failures else 0)


if __name__ == "__main__":
    main()
