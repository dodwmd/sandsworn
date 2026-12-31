"""Checks for the glint family: ramp hexes, luma cap, seams, cold-spark rule, leeward lip, mask packing, stage readability, rosette normal.

Unlike the terrain checks, amber is expected here: the glint albedo must hit the glint ramp hexes of art bible 1.2.
"""

import numpy as np

import check_normal
import check_pixels
import glint_art
import glint_sparks
import glint_stages
import palette
from check_pixels import hue_saturation_value, luma
from periodic import box_down

HEX_TOLERANCE = 9
MIN_HEX_SHARE = {"crust": 0.02, "base": 0.002, "body": 0.0005, "shadow": 0.0005}
COLD_HUE = (165.0, 205.0)
AMBER_HUE = (12.0, 48.0)
MAX_OFF_RAMP_SHARE = 0.004
MEAN_HUE = (24.0, 38.0)
MIN_MEAN_SATURATION = 0.5
CRACK_LUMA = 0.22
LIP_PROBE_PX = 6
MIN_LIP_CONTRAST = 0.03
MIN_LUMA_SPREAD = 0.2
MIN_STAGE_GAP = 14.0
MIN_SATURATION_STEP = 0.03
COLD_LIMIT = 1 / 8
SPARK_AREA_PX = np.pi * glint_sparks.RADIUS_PX**2
COLD_AREA_RANGE = (0.3, 1.8)
LUMA_EPSILON = 1.5 / 255.0
HEX_ROLES = {
    "crust": palette.GLINT_CRUST,
    "base": palette.GLINT_BASE,
    "body": palette.GLINT_BODY,
    "shadow": palette.GLINT_SHADOW,
}


def rgb255(code):
    return np.array(palette.hex_to_srgb(code)) * 255.0


def share_near(pixels, target):
    return float((np.abs(pixels.astype(np.int16) - target).max(axis=-1) <= HEX_TOLERANCE).mean())


def check_size(name, pixels, channels):
    size = palette.GLINT_SIZES[name]
    ok = pixels.shape == (size, size, channels)
    return [] if ok else [f"{name}: shape {pixels.shape}, expected {size} square with {channels} channels"]


def check_ramp_hexes(pixels):
    failures = []
    for role, code in HEX_ROLES.items():
        share = share_near(pixels, rgb255(code))
        print(f"GLINT hex {role} #{code}: {share * 100:.3f} percent of pixels within {HEX_TOLERANCE}")
        if share < MIN_HEX_SHARE[role]:
            failures.append(f"glint: ramp hex {role} #{code} missing ({share * 100:.3f} percent)")
    return failures


def check_peak_luma(pixels):
    peak = float(luma(pixels).max())
    print(f"GLINT peak luma {peak:.3f}, cap {glint_art.PEAK_LUMA:.3f} (10 percent under the brightest sand highlight)")
    return [] if peak <= glint_art.PEAK_LUMA + LUMA_EPSILON else [f"glint: peak luma {peak:.3f} over the cap {glint_art.PEAK_LUMA:.3f}"]


def cold_mask(hue, saturation, value):
    return (hue >= COLD_HUE[0]) & (hue <= COLD_HUE[1]) & (saturation > 0.05) & (value > 0.4)


def check_hue(pixels):
    hue, saturation, value = hue_saturation_value(pixels)
    amber = (hue >= AMBER_HUE[0]) & (hue <= AMBER_HUE[1])
    off = float((~amber & ~cold_mask(hue, saturation, value)).mean())
    mean_hue = float(hue[amber].mean())
    mean_saturation = float(saturation.mean())
    print(f"GLINT hue: mean amber hue {mean_hue:.1f}, mean saturation {mean_saturation:.2f}, off-ramp share {off * 100:.3f} percent")
    failures = []
    if off > MAX_OFF_RAMP_SHARE or not MEAN_HUE[0] <= mean_hue <= MEAN_HUE[1] or mean_saturation < MIN_MEAN_SATURATION:
        failures.append("glint: colour is off the amber ramp")
    return failures


def check_relief(pixels):
    low, high = np.percentile(luma(pixels), [5, 95])
    print(f"GLINT relief: luma p5 {low:.3f} p95 {high:.3f}")
    return [] if high - low >= MIN_LUMA_SPREAD else ["glint: flat, no lit relief"]


def check_lip(pixels):
    """Wind-packed sand piles on the lee (east) side of each crack, so the band east of a crack is darker than the band west."""
    brightness = luma(pixels)
    crack = brightness < CRACK_LUMA
    east = np.roll(brightness, -LIP_PROBE_PX, axis=1)[crack & ~np.roll(crack, -LIP_PROBE_PX, axis=1)]
    west = np.roll(brightness, LIP_PROBE_PX, axis=1)[crack & ~np.roll(crack, LIP_PROBE_PX, axis=1)]
    contrast = float(west.mean() - east.mean())
    print(f"GLINT lip: luma west of cracks {west.mean():.3f}, east {east.mean():.3f}")
    return [] if contrast >= MIN_LIP_CONTRAST else ["glint: the leeward (east) side of the cracks is not darker"]


def count_blocks(alpha, value):
    present = alpha == value
    corners = present & ~np.roll(present, 1, axis=0) & ~np.roll(present, 1, axis=1)
    return int(corners.sum())


def check_cold_rule(pixels, full_mask):
    cold_sites = count_blocks(full_mask[..., 3], glint_sparks.COLD_ALPHA)
    warm_sites = count_blocks(full_mask[..., 3], glint_sparks.WARM_ALPHA)
    hue, saturation, value = hue_saturation_value(pixels)
    area = int(cold_mask(hue, saturation, value).sum())
    expected = cold_sites * SPARK_AREA_PX
    print(f"GLINT cold: {cold_sites} cold of {cold_sites + warm_sites} sparks, {area} cold pixels against {expected:.0f} expected")
    failures = []
    if cold_sites == 0 or cold_sites > COLD_LIMIT * (cold_sites + warm_sites):
        failures.append(f"glint: {cold_sites} cold sparks of {cold_sites + warm_sites} breaks the 1 in 8 rule")
    if not COLD_AREA_RANGE[0] * expected <= area <= COLD_AREA_RANGE[1] * expected:
        failures.append("glint: cold tint pixels do not match the cold spark sites")
    return failures


def albedo_failures(pixels, full_mask):
    failures = check_pixels.check_seams("glint", pixels) + check_pixels.check_wrap_step("glint", pixels)
    failures += check_pixels.check_value_floor("glint", pixels)
    return failures + check_ramp_hexes(pixels) + check_peak_luma(pixels) + check_hue(pixels) + check_relief(pixels) + check_lip(pixels) + check_cold_rule(pixels, full_mask)


def mask_stats(masks):
    return {stage: mask[..., :3].reshape(-1, 3).mean(axis=0) / 255.0 for stage, mask in masks.items()}


def check_stage_order(masks):
    stats = mask_stats(masks)
    crystal = [stats[stage][0] for stage in palette.STAGES]
    crust = [stats[stage][1] for stage in palette.STAGES]
    sparks = [count_blocks(masks[stage][..., 3], glint_sparks.WARM_ALPHA) + count_blocks(masks[stage][..., 3], glint_sparks.COLD_ALPHA) for stage in palette.STAGES]
    print(f"GLINT stages: crystal {np.round(crystal, 3).tolist()}, crust {np.round(crust, 3).tolist()}, sparks {sparks}")
    failures = []
    if not (crystal[0] > crystal[1] > crystal[2] > crystal[3] == 0.0):
        failures.append("glint masks: crystal share does not fall full > medium > thin > spent = 0")
    if not (crust[0] > 0.97 and crust[0] > crust[1] > crust[2] > crust[3] == 0.0):
        failures.append("glint masks: crust share does not fall full > medium > thin > spent = 0")
    if not (sparks[0] > sparks[1] > sparks[2] > sparks[3] == 0 and sparks[2] <= 0.4 * sparks[0]):
        failures.append("glint masks: spark sites do not thin out to a quarter and none when spent")
    return failures


def check_mask(name, mask):
    failures = []
    rgb = np.repeat(mask[..., 3:4], 3, axis=2)
    failures += check_pixels.check_seams(name, mask[..., :3]) + check_pixels.check_wrap_step(name, mask[..., :3])
    if not set(np.unique(mask[..., 3]).tolist()) <= {0, glint_sparks.COLD_ALPHA, glint_sparks.WARM_ALPHA}:
        failures.append(f"{name}: alpha holds values other than none, warm or cold sparks")
    return failures + check_pixels.check_wrap_step(f"{name} alpha", rgb)


def stage_summary(sand, albedo, masks):
    glint = box_down(albedo.astype(np.float32), 4)
    summary = {}
    for stage in palette.STAGES:
        mean = glint_stages.stage_ground(sand, glint, masks[stage], stage).reshape(-1, 3).mean(axis=0)
        saturation = float(hue_saturation_value(mean[None, :].astype(np.float32))[1][0])
        summary[stage] = (mean, saturation)
    return summary


def check_stage_colours(sand, albedo, masks):
    summary = stage_summary(sand, albedo, masks)
    stages = list(summary)
    saturations = [summary[stage][1] for stage in stages]
    print(f"GLINT stage colour: mean saturation {np.round(saturations, 3).tolist()}, " + ", ".join(f"{s} {summary[s][0].round(0).tolist()}" for s in stages))
    failures = []
    for near, far in zip(stages, stages[1:], strict=False):
        gap = float(np.linalg.norm(summary[near][0] - summary[far][0]))
        if gap < MIN_STAGE_GAP or summary[near][1] - summary[far][1] < MIN_SATURATION_STEP:
            failures.append(f"glint: stages {near} and {far} are not readable by colour alone (gap {gap:.1f})")
    return failures


def size_failures(images):
    failures = check_size("glint", images["glint"], 3) + check_size("glint-normal", images["glint-normal"], 3)
    for stage in palette.STAGES:
        failures += check_size(f"glint-mask-{stage}", images[f"glint-mask-{stage}"], 4)
    return failures


def glint_failures(images):
    wrong_size = size_failures(images)
    if wrong_size:
        return wrong_size
    masks = {stage: images[f"glint-mask-{stage}"] for stage in palette.STAGES}
    failures = albedo_failures(images["glint"], masks["full"])
    failures += check_pixels.check_wrap_step("glint-normal", images["glint-normal"])
    failures += check_normal.check_pit_normal(images["glint-normal"], "glint-normal")
    for stage, mask in masks.items():
        failures += check_mask(f"glint-mask-{stage}", mask)
    sand = images["sand-open"][:256, :256].astype(np.float32)
    return failures + check_stage_order(masks) + check_stage_colours(sand, images["glint"], masks)


def clipped(values):
    return np.clip(values, 0, 255).astype(np.uint8)


def resampled(pixels, factor):
    index = (np.arange(pixels.shape[0]) * factor).astype(int)
    return pixels[index][:, index]


def with_patch(pixels, code, size):
    patched = pixels.copy()
    patched[100 : 100 + size, 100 : 100 + size] = np.array(palette.hex_to_srgb(code)) * 255.0
    return patched


def cold_swapped(mask):
    swapped = mask.copy()
    swapped[..., 3] = np.where(swapped[..., 3] == glint_sparks.WARM_ALPHA, glint_sparks.COLD_ALPHA, swapped[..., 3])
    return swapped


def albedo_variants(images):
    albedo = images["glint"]
    ramp = np.linspace(0, 40, albedo.shape[1], dtype=np.float32)[None, :, None]
    grey = np.repeat(luma(albedo)[..., None] * 255.0, 3, axis=2)
    return {
        "albedo seam (brightness gradient)": {"glint": clipped(albedo + ramp)},
        "albedo not periodic (resampled by 0.9)": {"glint": resampled(albedo, 0.9)},
        "albedo with an uncapped cream patch": {"glint": with_patch(albedo, palette.GLINT_SPARK, 12)},
        "albedo with a black patch": {"glint": with_patch(albedo, "000000", 8)},
        "albedo desaturated": {"glint": clipped(0.3 * albedo + 0.7 * grey + 30)},
        "albedo mirrored (lip on the west)": {"glint": albedo[:, ::-1]},
        "albedo with red and blue swapped": {"glint": albedo[..., ::-1]},
        "albedo wrong size": {"glint": albedo[:512, :512]},
        "full mask with too many cold sparks": {"glint-mask-full": cold_swapped(images["glint-mask-full"])},
    }


def mask_variants(images):
    full, medium, spent = (images[f"glint-mask-{stage}"] for stage in ("full", "medium", "spent"))
    crystal_spent = spent.copy()
    crystal_spent[..., 0] = 90
    swapped = full.copy()
    swapped[..., [0, 3]] = full[..., [3, 0]]
    return {
        "full and medium masks swapped": {"glint-mask-full": medium, "glint-mask-medium": full},
        "spent mask holds crystal": {"glint-mask-spent": crystal_spent},
        "thin mask copy of full (stages not readable)": {"glint-mask-thin": full},
        "mask channels swapped (red and alpha)": {"glint-mask-full": swapped},
        "mask not periodic (resampled by 0.9)": {"glint-mask-medium": resampled(medium, 0.9)},
    }


def normal_variants(images):
    normal = images["glint-normal"]
    flipped = normal.copy()
    flipped[..., 1] = 255 - normal[..., 1]
    faded = check_normal.decode(normal)
    faded[..., :2] *= 0.1
    faded /= np.linalg.norm(faded, axis=-1, keepdims=True)
    return {
        "glint normal with flipped green": {"glint-normal": flipped},
        "glint normal relief faded to a tenth": {"glint-normal": clipped((faded + 1.0) * 127.5 + 0.5)},
        "glint normal not periodic (resampled by 0.9)": {"glint-normal": resampled(normal, 0.9)},
    }


def selftest(images, quiet):
    missed = []
    variants = {**albedo_variants(images), **mask_variants(images), **normal_variants(images)}
    for label, replaced in variants.items():
        failures = quiet(glint_failures, {**images, **replaced})
        print(f"SELFTEST {label}: {'caught' if failures else 'MISSED'} {failures[:2]}")
        if not failures:
            missed.append(label)
    return missed
