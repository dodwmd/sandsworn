"""Per-texture pixel checks: size, seams, wrap step in a half-shifted view, palette, amber, value floor, ripples, joints."""

import numpy as np

import palette

SEAM_LOCAL_RATIO = 1.5
SEAM_FLOOR = 1.0
WRAP_WINDOW = 4
WRAP_MARGIN = 1.0
MEAN_TOLERANCE = 4
AMBER_HUE = (22.0, 38.0)
AMBER_MIN_SATURATION = 0.7
AMBER_MIN_VALUE = 0.6
MAX_SATURATION = 0.6
VALUE_FLOOR_8BIT = 38
RIPPLE_CYCLES = {"sand-open": (26, 28), "sand-dune": (7, 9)}
RIPPLE_FREE_PROMINENCE = 12.0
RIPPLE_BAND_START = 12
JOINT_LUMA_LIMIT = 0.12


def luma(pixels):
    return (pixels[..., 0] * 0.2126 + pixels[..., 1] * 0.7152 + pixels[..., 2] * 0.0722) / 255.0


def hue_saturation_value(pixels):
    rgb = pixels.astype(np.float64) / 255.0
    high, low = rgb.max(axis=-1), rgb.min(axis=-1)
    span = high - low
    safe = np.where(span == 0, 1.0, span)
    red, green, blue = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    sector = np.where(high == red, ((green - blue) / safe) % 6, np.where(high == green, (blue - red) / safe + 2, (red - green) / safe + 4))
    hue = np.where(span == 0, 0.0, sector * 60.0)
    saturation = np.where(high == 0, 0.0, span / np.where(high == 0, 1.0, high))
    return hue, saturation, high


def seam_report(pixels):
    wide = pixels.astype(np.int16)
    report = {}
    for label, axis in (("x", 1), ("y", 0)):
        moved = np.moveaxis(wide, axis, 0)
        steps = np.abs(np.diff(moved, axis=0)).mean(axis=(1, 2))
        wrap = np.abs(moved[0] - moved[-1]).mean()
        report[label] = (wrap, max(steps[0], steps[-1]), steps.mean())
    return report


def check_seams(name, pixels):
    failures = []
    for label, (wrap, local, mean) in seam_report(pixels).items():
        print(f"SEAM {name} {label}: wrap delta {wrap:.2f} | next to the edge {local:.2f} | interior mean {mean:.2f}")
        if wrap > SEAM_LOCAL_RATIO * local + SEAM_FLOOR:
            failures.append(f"{name}: seam on {label} axis")
    return failures


def window_steps(profile):
    """Mean of the next WRAP_WINDOW samples minus the mean of the previous WRAP_WINDOW, at every position."""
    sums = np.concatenate([[0.0], np.cumsum(profile)])
    index = np.arange(WRAP_WINDOW, len(profile) - WRAP_WINDOW + 1)
    return index, (sums[index + WRAP_WINDOW] - 2 * sums[index] + sums[index - WRAP_WINDOW]) / WRAP_WINDOW


def shifted_wrap_excess(pixels, axis):
    """Smoothed step at the wrap in a view shifted by half a repeat, and the p99 of every other smoothed step."""
    shifted = np.roll(pixels.astype(np.float64), pixels.shape[axis] // 2, axis=axis)
    profile = np.moveaxis(luma(shifted) * 255.0, axis, 0).mean(axis=1)
    index, steps = window_steps(profile)
    middle = len(profile) // 2
    wrap = abs(steps[index == middle][0])
    interior = np.abs(steps[np.abs(index - middle) > WRAP_WINDOW])
    return wrap, np.percentile(interior, 99)


def check_wrap_step(name, pixels):
    failures = []
    for label, axis in (("x", 1), ("y", 0)):
        wrap, limit = shifted_wrap_excess(pixels, axis)
        print(f"WRAP {name} {label}: smoothed step {wrap:.2f} at the wrap in a half-shifted view, interior p99 {limit:.2f}")
        if wrap > limit + WRAP_MARGIN:
            failures.append(f"{name}: smoothed step across the wrap on {label}")
    return failures


def check_palette(name, pixels, codes):
    base = np.array(palette.hex_to_srgb(codes[0])) * 255.0
    mean = pixels.reshape(-1, 3).mean(axis=0)
    drift = np.abs(mean - base).max()
    low, high = np.percentile(luma(pixels), [1, 99])
    print(f"PALETTE {name}: mean {mean.round(1).tolist()} base {base.round(1).tolist()} drift {drift:.1f} luma p1 {low:.3f} p99 {high:.3f}")
    return [f"{name}: mean colour off the base hex by {drift:.1f}"] if drift > MEAN_TOLERANCE else []


def check_amber(name, pixels):
    hue, saturation, value = hue_saturation_value(pixels)
    amber = (hue >= AMBER_HUE[0]) & (hue <= AMBER_HUE[1]) & (saturation >= AMBER_MIN_SATURATION) & (value >= AMBER_MIN_VALUE)
    print(f"AMBER {name}: {int(amber.sum())} amber pixels of {amber.size}, max saturation {saturation.max():.2f}")
    return [f"{name}: amber or oversaturated pixels"] if amber.any() or saturation.max() > MAX_SATURATION else []


def check_value_floor(name, pixels):
    value = pixels.max(axis=-1)
    below = int((value < VALUE_FLOOR_8BIT).sum())
    print(f"FLOOR {name}: darkest value {value.min() / 255.0:.3f}, {below} pixels below 15 percent")
    return [f"{name}: {below} pixels under the 15 percent value floor"] if below else []


def column_spectrum(pixels):
    profile = luma(pixels).mean(axis=0)
    return np.abs(np.fft.rfft(profile - profile.mean()))[1:80]


def check_ripples(name, pixels):
    banded = name not in RIPPLE_CYCLES
    start = RIPPLE_BAND_START if banded else 0
    spectrum = column_spectrum(pixels)[start:]
    peak = int(spectrum.argmax()) + start + 1
    prominence = spectrum.max() / np.median(spectrum)
    print(f"RIPPLE {name}: dominant {peak} cycles per repeat, prominence {prominence:.1f}")
    if banded:
        return [] if prominence < RIPPLE_FREE_PROMINENCE else [f"{name}: unexpected ripple peak"]
    low, high = RIPPLE_CYCLES[name]
    return [] if low <= peak <= high else [f"{name}: ripple cycles {peak} outside {low}-{high}"]


def check_joints(name, pixels):
    size = pixels.shape[0]
    columns = luma(pixels).mean(axis=0)
    on_line = columns[[(-2 + offset) % size for offset in range(5)]].mean()
    on_middle = columns[[size // 2 - 2 + offset for offset in range(5)]].mean()
    joint_luma = palette.hex_luma(palette.SLAB[1])
    print(f"JOINT {name}: tile-line column luma {on_line:.3f} and {on_middle:.3f}, joint hex luma {joint_luma:.3f}, surface {columns.mean():.3f}")
    off = max(abs(on_line - joint_luma), abs(on_middle - joint_luma))
    return [] if off <= JOINT_LUMA_LIMIT else [f"{name}: joints are not on the tile lines"]


def check_size(name, pixels):
    height, width, channels = pixels.shape
    ok = height == width == palette.SIZES[name] and channels == 3
    return [] if ok else [f"{name}: size {width}x{height}x{channels}, expected {palette.SIZES[name]} square RGB"]


def albedo_failures(name, pixels):
    failures = check_palette(name, pixels, palette.PALETTES[name]) + check_amber(name, pixels) + check_value_floor(name, pixels)
    if name.startswith("sand"):
        failures += check_ripples(name, pixels)
    if name == "slab":
        failures += check_joints(name, pixels)
    return failures
