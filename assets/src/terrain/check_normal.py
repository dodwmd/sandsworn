"""Checks for the pit normal map: unit length, z, centring, green-up sign, tight seam, and relief that survives mips."""

import numpy as np

LENGTH_RANGE = (0.97, 1.03)
MIN_Z = 0.9
MAX_MEAN_XY = 0.01
MIN_IRROTATIONAL = 0.8
IRROTATIONAL_GAP = 0.1
SEAM_INTERIOR_RATIO = 1.25
SEAM_FLOOR = 0.25
MIP_LEVELS = 2
MIN_MIP_RMS_DEGREES = 1.5


def decode(pixels):
    return pixels.astype(np.float64) / 255.0 * 2.0 - 1.0


def irrotational_fraction(field_column, field_row):
    columns = np.fft.fftfreq(field_column.shape[1])[None, :]
    rows = np.fft.fftfreq(field_column.shape[0])[:, None]
    along = np.fft.fft2(field_column) * columns + np.fft.fft2(field_row) * rows
    norm = np.maximum(columns**2 + rows**2, 1e-12)
    total = (np.abs(np.fft.fft2(field_column)) ** 2 + np.abs(np.fft.fft2(field_row)) ** 2).sum()
    return float((np.abs(along) ** 2 / norm).sum() / total)


def green_up_fractions(normal):
    """Rows run south, so the OpenGL height gradient is (-x, +y) in (column, row); a flipped green gives (-x, -y)."""
    return irrotational_fraction(-normal[..., 0], normal[..., 1]), irrotational_fraction(-normal[..., 0], -normal[..., 1])


def tilt_degrees(normal):
    return np.degrees(np.arctan2(np.hypot(normal[..., 0], normal[..., 1]), normal[..., 2]))


def mip_rms_tilt(normal, level):
    factor = 2**level
    size = normal.shape[0] // factor
    blocks = normal.reshape(size, factor, size, factor, 3).mean(axis=(1, 3))
    return float(np.sqrt((tilt_degrees(blocks) ** 2).mean()))


def seam_deltas(pixels):
    wide = pixels.astype(np.int16)
    out = {}
    for label, axis in (("x", 1), ("y", 0)):
        moved = np.moveaxis(wide, axis, 0)
        out[label] = (np.abs(moved[0] - moved[-1]).mean(), np.abs(np.diff(moved, axis=0)).mean())
    return out


def check_normal_seams(name, pixels):
    failures = []
    for label, (wrap, interior) in seam_deltas(pixels).items():
        print(f"NORMAL seam {label}: wrap delta {wrap:.2f} against interior mean {interior:.2f}")
        if wrap > SEAM_INTERIOR_RATIO * interior + SEAM_FLOOR:
            failures.append(f"{name}: seam on {label} axis")
    return failures


def check_pit_normal(pixels, name="pit-normal"):
    normal = decode(pixels)
    length = np.linalg.norm(normal, axis=-1)
    means = normal.reshape(-1, 3).mean(axis=0)
    correct, flipped = green_up_fractions(normal)
    tilts = [mip_rms_tilt(normal, level) for level in range(MIP_LEVELS + 1)]
    print(f"NORMAL length {length.min():.3f}-{length.max():.3f}, z min {normal[..., 2].min():.3f}, mean xy {means[0]:+.4f} {means[1]:+.4f}")
    print(f"NORMAL green up: gradient field {correct:.2f} irrotational, flipped green {flipped:.2f}")
    print(f"NORMAL tilt: max {tilt_degrees(normal).max():.1f} degrees, rms per mip {[round(t, 1) for t in tilts]} degrees")
    failures = check_normal_seams(name, pixels)
    if length.min() < LENGTH_RANGE[0] or length.max() > LENGTH_RANGE[1]:
        failures.append(f"{name}: vectors are not unit length")
    if normal[..., 2].min() < MIN_Z:
        failures.append(f"{name}: z below 0.9")
    if np.abs(means[:2]).max() > MAX_MEAN_XY:
        failures.append(f"{name}: mean x or y is not centred")
    if correct < MIN_IRROTATIONAL or correct - flipped < IRROTATIONAL_GAP:
        failures.append(f"{name}: green channel is not up (not a consistent OpenGL height gradient)")
    if tilts[MIP_LEVELS] < MIN_MIP_RMS_DEGREES:
        failures.append(f"{name}: relief fades at mip {MIP_LEVELS} (rms tilt {tilts[MIP_LEVELS]:.2f} degrees)")
    return failures
