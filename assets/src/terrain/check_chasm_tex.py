"""Checks for the chasm maps (art bible 1b.3, 5.7): size, seams, palette, amber, value floor, relative luminance rules, strata, memory.

nix-shell --run "blender -b --factory-startup --python-exit-code 1 --python assets/src/terrain/check_chasm_tex.py -- <texture dir>"
nix-shell --run "blender -b --factory-startup --python-exit-code 1 --python assets/src/terrain/check_chasm_tex.py -- --selftest <texture dir>"

Exit status is non-zero when any check fails. --selftest breaks copies of the real maps on purpose and exits non-zero when a
check does not catch its breakage.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import check_memory
import check_pixels
import chasm_crack_floor
import chasm_palette as cp
import pngio

MIB = 1024 * 1024
CHASM_CHANNELS = {"chasm-floor": 3, "chasm-wall": 3, "chasm-depth": 4}
INTERIOR_LIMIT = 75.0
CRACK_LIMIT = 30.0
CRACK_FLOOR_FACTOR = chasm_crack_floor.FACTOR
MAX_HUE_TURN = 3.0
MAX_SATURATION_LOSS = 0.03
MIN_SPREAD_KEPT = 0.6
MIN_VALUE = 0.15
MAX_CLAMPED_SHARE = 0.20
CRACK_DOC_PERCENT = 17.0
VALLEY_DOC_PERCENT = 72.0
MAX_FLOOR_SATURATION = 0.40
LUMINANCE_TOLERANCE = 3.0
DOC_PERCENT = {"FLOOR": 72, "WALL": 71, "WALL_LIT": 65, "FLOOR_SEAM": 52, "CRACK_FLOOR": 17, "WALL_SHADOW": 29, "RIM_LIP": 214}
STRATA_BANDS = (8, 20)
NEW_BPP = {"chasm-floor": 3, "chasm-wall": 3, "chasm-depth": 4}


def linear_percent_of_rock(pixels):
    srgb = pixels[..., :3].astype(np.float64) / 255.0
    linear = np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)
    return 100.0 * (linear @ np.array([0.2126, 0.7152, 0.0722])) / cp.luminance(cp.ROCK)


def hex_percent(name):
    code = getattr(cp, name)
    return cp.percent_of_rock(code[0] if isinstance(code, tuple) else code)


def palette_failures():
    failures = []
    for name, expected in DOC_PERCENT.items():
        got = hex_percent(name)
        if abs(got - expected) > LUMINANCE_TOLERANCE:
            failures.append(f"{name}: {got:.1f} percent of rock, the doc says {expected}")
    interior = {name: hex_percent(name) for name in ("FLOOR", "WALL", "WALL_LIT", "FLOOR_SEAM")}
    failures += [f"{name}: {value:.1f} percent over the interior limit {INTERIOR_LIMIT:.0f}" for name, value in interior.items() if value > INTERIOR_LIMIT]
    if not hex_percent("FLOOR") > max(hex_percent("WALL_LIT"), hex_percent("WALL_SHADOW")):
        failures.append("the valley floor is not lighter than the lit and shadow walls")
    if max(hex_percent("CRACK_FLOOR"), hex_percent("WALL_SHADOW")) > CRACK_LIMIT:
        failures.append("crack floor or shadow wall over 30 percent of rock")
    if hex_percent("RIM_LIP") < 2.0 * hex_percent("WALL_LIT"):
        failures.append("rim lip is under twice the lit wall")
    every = [cp.RIM_LIP, cp.WALL_LIT, cp.WALL_SHADOW, cp.CRACK_FLOOR, cp.FLOOR_SEAM, *cp.FLOOR, *cp.WALL]
    failures += [f"#{code}: value under 0.15" for code in every if cp.saturation_value(code)[1] < 0.15]
    failures += [f"#{code}: as light as rock" for code in every if code != cp.RIM_LIP and hex_percent_of(code) >= 100.0]
    return failures


def hex_percent_of(code):
    return cp.percent_of_rock(code)


def rim_rows(size):
    return slice(int((1 - cp.RIM_BAND[1]) * size) + 2, int((1 - cp.RIM_BAND[0]) * size) - 1)


def strata_rows(size):
    return slice(int((1 - 0.92) * size), size)


def to_linear(pixels):
    srgb = pixels[..., :3].astype(np.float64) / 255.0
    return np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)


def to_value(linear):
    srgb = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.maximum(linear, 1e-12) ** (1 / 2.4) - 0.055)
    return srgb.max(axis=-1)


def percent_of_linear(linear):
    return 100.0 * (linear @ np.array([0.2126, 0.7152, 0.0722])).mean() / cp.luminance(cp.ROCK)


def crack_floor_texels(images):
    """Linear floor texels and depth R shades, flattened in the same order: the depth mask covers the floor at half the resolution."""
    shade = np.repeat(np.repeat(images["chasm-depth"][..., 0].astype(np.float64) / 255.0, 2, axis=0), 2, axis=1)
    return to_linear(images["chasm-floor"]).reshape(-1, 3), shade.reshape(-1)


def per_channel_floor(floor, shade):
    """The round 2 mistake, kept as a breakage for the selftest: every channel raised to the value floor, which greys the colour."""
    return tuple(max(channel, chasm_crack_floor.VALUE_FLOOR_LINEAR) for channel in chasm_crack_floor.darkened(floor, shade))


def composed_crack_floor(images, compose):
    """Per texel: (the crack floor before the value floor, the composed crack floor), both linear, shape (n, 3)."""
    floor, shade = crack_floor_texels(images)
    raw = np.array([chasm_crack_floor.darkened(texel, s) for texel, s in zip(floor, shade, strict=True)])
    return raw, np.array([compose(texel, s) for texel, s in zip(floor, shade, strict=True)])


def encoded(linear):
    return 255.0 * np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.maximum(linear, 1e-12) ** (1 / 2.4) - 0.055)


def colour_shift(raw, clamped):
    """(mean hue change in degrees, mean saturation change) over the texels the value floor altered."""
    altered = (clamped != raw).any(axis=-1)
    hue_before, sat_before, _ = check_pixels.hue_saturation_value(encoded(raw[altered]))
    hue_after, sat_after, _ = check_pixels.hue_saturation_value(encoded(clamped[altered]))
    turn = np.abs(hue_after - hue_before)
    return float(np.minimum(turn, 360.0 - turn).mean()), float((sat_before - sat_after).mean())


def relative_spread(linear):
    luminance = linear @ np.array([0.2126, 0.7152, 0.0722])
    return float(luminance.std() / luminance.mean())


def composition_failures(images, compose=chasm_crack_floor.crack_floor):
    raw, clamped = composed_crack_floor(images, compose)
    value = to_value(clamped)
    share = float((to_value(raw) < MIN_VALUE).mean())
    valley = percent_of_linear(to_linear(images["chasm-floor"]))
    hue_turn, saturation_loss = colour_shift(raw, clamped)
    spread = relative_spread(clamped) / relative_spread(raw)
    print(f"COMPOSED crack floor: {percent_of_linear(raw):.1f} percent of rock before the value floor (doc {CRACK_DOC_PERCENT:.0f}), {percent_of_linear(clamped):.1f} after; {100 * share:.1f} percent of texels raised, min V {value.min():.3f}; hue turned {hue_turn:.2f} deg and saturation lost {saturation_loss:.3f} on the raised texels; luminance spread kept {100 * spread:.0f} percent; valley floor {valley:.1f} (doc {VALLEY_DOC_PERCENT:.0f}, depth R does not apply)")
    failures = []
    if value.min() < MIN_VALUE - 1e-3:
        failures.append(f"composed crack floor: a texel has V {value.min():.3f}, under {MIN_VALUE}")
    if abs(percent_of_linear(raw) - CRACK_DOC_PERCENT) > LUMINANCE_TOLERANCE:
        failures.append(f"composed crack floor: {percent_of_linear(raw):.1f} percent of rock before the value floor, the doc says {CRACK_DOC_PERCENT:.0f}")
    if share > MAX_CLAMPED_SHARE:
        failures.append(f"composed crack floor: {100 * share:.0f} percent of texels need the value floor, over {100 * MAX_CLAMPED_SHARE:.0f}")
    if hue_turn > MAX_HUE_TURN or saturation_loss > MAX_SATURATION_LOSS:
        failures.append(f"composed crack floor: the value floor turns the hue by {hue_turn:.1f} deg and takes {saturation_loss:.2f} of the saturation (limits {MAX_HUE_TURN}, {MAX_SATURATION_LOSS})")
    if spread < MIN_SPREAD_KEPT:
        failures.append(f"composed crack floor: the value floor keeps only {100 * spread:.0f} percent of the luminance variation, under {100 * MIN_SPREAD_KEPT:.0f}")
    if abs(valley - VALLEY_DOC_PERCENT) > LUMINANCE_TOLERANCE:
        failures.append(f"valley floor: {valley:.1f} percent of rock, the doc says {VALLEY_DOC_PERCENT:.0f}")
    return failures


def check_floor(pixels):
    failures = check_pixels.check_palette("chasm-floor", pixels, cp.FLOOR)
    percent = linear_percent_of_rock(pixels)
    saturation = check_pixels.hue_saturation_value(pixels)[1]
    print(f"LUMINANCE chasm-floor: mean {percent.mean():.1f} percent of rock, p99.9 {np.percentile(percent, 99.9):.1f}; mean saturation {saturation.mean():.2f}")
    if percent.mean() > INTERIOR_LIMIT or np.percentile(percent, 99.9) >= 100.0:
        failures.append("chasm-floor: over 75 percent of rock on average, or as light as rock")
    if percent.mean() * CRACK_FLOOR_FACTOR > CRACK_LIMIT:
        failures.append("chasm-floor: the crack floor (darkened by the factor) is over 30 percent of rock")
    if saturation.mean() >= MAX_FLOOR_SATURATION:
        failures.append("chasm-floor: mean saturation at or over 0.40")
    return failures


def band_count(profile):
    """Strata bands in a column-averaged luminance profile: runs of rows between strong steps."""
    smooth = np.convolve(profile, np.ones(5) / 5, mode="same")[4:-4]
    steps = np.abs(np.diff(smooth))
    strong = steps > max(0.15, steps.std() * 1.2)
    return int((strong[1:] & ~strong[:-1]).sum())


def check_wall(pixels):
    size = pixels.shape[0]
    strata, rim = pixels[strata_rows(size)], pixels[rim_rows(size)]
    failures = check_pixels.check_palette("chasm-wall", np.concatenate([strata, strata]), cp.WALL)
    strata_percent = linear_percent_of_rock(strata)
    rim_percent = linear_percent_of_rock(rim).mean()
    bands = band_count(check_pixels.luma(strata).mean(axis=1) * 255.0)
    print(f"LUMINANCE chasm-wall: strata mean {strata_percent.mean():.1f} percent of rock, p99.9 {np.percentile(strata_percent, 99.9):.1f}; rim band mean {rim_percent:.1f}; {bands} strata steps")
    if strata_percent.mean() > INTERIOR_LIMIT or np.percentile(strata_percent, 99.9) >= 100.0:
        failures.append("chasm-wall: strata over 75 percent of rock on average, or as light as rock")
    if rim_percent < 2.0 * hex_percent("WALL_LIT"):
        failures.append(f"chasm-wall: rim band {rim_percent:.0f} percent is under twice the lit wall")
    if not STRATA_BANDS[0] <= bands <= STRATA_BANDS[1]:
        failures.append(f"chasm-wall: {bands} strata steps, expected {STRATA_BANDS[0]} to {STRATA_BANDS[1]}")
    return failures


def check_depth(pixels):
    failures = []
    if not (pixels[..., 3] == 255).all():
        failures.append("chasm-depth: alpha is not the constant spare 255")
    for index, label in enumerate(("depth shading", "crack width", "rim wear")):
        channel = pixels[..., index]
        print(f"DEPTH {label}: min {channel.min()} max {channel.max()} mean {channel.mean():.1f}")
    if pixels[..., 0].min() < 100:
        failures.append("chasm-depth: floor depth shading darker than 0.4 would black out the valley floor")
    if pixels[..., 1].std() < 10 or pixels[..., 2].std() < 10:
        failures.append("chasm-depth: crack width or rim wear channel is flat")
    return failures


def check_size(name, pixels):
    height, width, channels = pixels.shape
    ok = height == width == cp.SIZES[name] and channels == CHASM_CHANNELS[name]
    return [] if ok else [f"{name}: size {width}x{height}x{channels}"]


def texture_failures(name, pixels):
    failures = check_size(name, pixels) + check_pixels.check_seams(name, pixels) + check_pixels.check_wrap_step(name, pixels)
    if name == "chasm-depth":
        return failures + check_depth(pixels)
    failures += check_pixels.check_amber(name, pixels) + check_pixels.check_value_floor(name, pixels)
    return failures + (check_floor(pixels) if name == "chasm-floor" else check_wall(pixels))


def memory_failures(paths, texdir):
    raw = sum(cp.SIZES[name] ** 2 * NEW_BPP[name] for name in cp.SIZES) / MIB
    pixels = sum(cp.SIZES[name] ** 2 for name in cp.SIZES)
    gpu_rgba8 = check_memory.gpu_mib(pixels, check_memory.RGBA8_BYTES_PER_PIXEL)
    gpu_bc7 = check_memory.gpu_mib(pixels, check_memory.BC7_BYTES_PER_PIXEL)
    every = check_memory.terrain_pixels() + pixels + check_memory.reserved_pixels()
    total_bc7 = check_memory.gpu_mib(every, check_memory.BC7_BYTES_PER_PIXEL)
    disk = sum(os.path.getsize(path) for path in paths.values())
    print(f"MEMORY chasm maps: {raw:.2f} MiB raw (5.5 counts 1.75), GPU with mips RGBA8 {gpu_rgba8:.2f} MiB, BC7 {gpu_bc7:.2f} MiB, disk {disk / MIB:.2f} MiB; no normal of their own")
    print(f"MEMORY terrain + chasm + 5.5 reserves as BC7: {total_bc7:.2f} MiB, budget {check_memory.GPU_BUDGET_MIB:.0f} MiB")
    failures = []
    if abs(raw - 1.75) > 1e-9:
        failures.append(f"chasm maps are {raw:.2f} MiB raw, 5.5 counts 1.75")
    if total_bc7 > check_memory.GPU_BUDGET_MIB:
        failures.append(f"BC7 total {total_bc7:.2f} MiB over {check_memory.GPU_BUDGET_MIB:.0f} MiB")
    if not os.path.exists(os.path.join(texdir, "pit-normal.png")):
        failures.append("the shared pit normal is missing")
    return failures


def load(directory):
    paths = {name: os.path.join(directory, f"{name}.png") for name in cp.SIZES}
    missing = [name for name, path in paths.items() if not os.path.exists(path)]
    if missing:
        raise SystemExit(f"missing textures: {missing}")
    return paths, {name: pngio.read_png(path) for name, path in paths.items()}


def check_all(paths, images, texdir):
    failures = palette_failures()
    for name, pixels in images.items():
        failures += texture_failures(name, pixels)
    return failures + composition_failures(images) + memory_failures(paths, texdir)


def quiet(call, *args):
    stdout, sys.stdout = sys.stdout, open(os.devnull, "w")
    try:
        return call(*args)
    finally:
        sys.stdout.close()
        sys.stdout = stdout


def clipped(values):
    return np.clip(values, 0, 255).astype(np.uint8)


def variants(images):
    floor, wall, depth = images["chasm-floor"], images["chasm-wall"], images["chasm-depth"]
    dark = wall.copy()
    dark[200:210, 200:210] = 0
    amber = floor.copy()
    amber[100:103, 100:103] = (0xDF, 0x80, 0x20)
    no_rim = wall.copy()
    no_rim[rim_rows(512)] = wall[300:300 + (rim_rows(512).stop - rim_rows(512).start)]
    bad_alpha = depth.copy()
    bad_alpha[10:20, 10:20, 3] = 0
    ramp = np.linspace(0, 40, 512, dtype=np.float32)[None, :, None]
    return {
        "floor brighter than rock": ("chasm-floor", clipped(floor.astype(np.float32) * 1.6)),
        "amber patch on the floor": ("chasm-floor", amber),
        "floor seam (brightness gradient)": ("chasm-floor", clipped(floor + ramp)),
        "floor rolled half a repeat then cut": ("chasm-floor", np.concatenate([floor[:, :256], floor[:, 256:] + 30], axis=1).clip(0, 255).astype(np.uint8)),
        "black patch on the wall": ("chasm-wall", dark),
        "wall without the rim band": ("chasm-wall", no_rim),
        "wall with a wrong size": ("chasm-wall", wall[:256, :256]),
        "wall as bright as rock": ("chasm-wall", clipped(wall.astype(np.float32) * 1.7)),
        "depth mask with a hole in alpha": ("chasm-depth", bad_alpha),
        "flat depth mask": ("chasm-depth", np.full_like(depth, 255)),
    }


def composition_variants(images):
    crushed = images["chasm-depth"].copy()
    crushed[..., 0] = 110
    return {
        "floor half as bright, most crack texels under the value floor": {**images, "chasm-floor": clipped(images["chasm-floor"].astype(np.float32) * 0.5)},
        "depth R crushed, crack floor far below the doc": {**images, "chasm-depth": crushed},
    }


def composer_variants():
    return {"value floor applied per channel, which greys the crack floor": per_channel_floor}


def selftest(images):
    missed = []
    for label, variant in composition_variants(images).items():
        failures = quiet(composition_failures, variant)
        print(f"SELFTEST {label}: {'caught' if failures else 'MISSED'} {failures[:2]}")
        if not failures:
            missed.append(label)
    for label, compose in composer_variants().items():
        failures = quiet(composition_failures, images, compose)
        print(f"SELFTEST {label}: {'caught' if failures else 'MISSED'} {failures[:2]}")
        if not failures:
            missed.append(label)
    for label, (name, pixels) in variants(images).items():
        failures = quiet(texture_failures, name, pixels)
        print(f"SELFTEST {label}: {'caught' if failures else 'MISSED'} {failures[:2]}")
        if not failures:
            missed.append(label)
    return missed


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    texdir = os.path.abspath(args[-1])
    paths, images = load(texdir)
    if "--selftest" in args:
        missed = selftest(images)
        print("SELFTEST " + ("FAIL: " + ", ".join(missed) if missed else "OK: every breakage was caught"))
        raise SystemExit(1 if missed else 0)
    failures = check_all(paths, images, texdir)
    print("CHECK " + ("FAIL: " + "; ".join(failures) if failures else "OK"))
    raise SystemExit(1 if failures else 0)


if __name__ == "__main__":
    main()
