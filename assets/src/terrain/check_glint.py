"""Checks for the glint family: ramp hexes, luma cap, seams, cold-spark rule, leeward lip, mask packing, rosette normal; check_stages.py has the stage composites and spark sites.

Unlike the terrain checks, amber is expected here: the glint albedo must hit the glint ramp hexes of art bible 1.2.
"""

from unittest import mock

import numpy as np

import check_normal
import check_pixels
import glint_art
import glint_shader
import glint_sparks
import glint_world
import palette
from check_pixels import hue_saturation_value, luma
from check_stages import LUMA_EPSILON, cold_mask, count_blocks, stage_failures

HEX_TOLERANCE = 9
SIDEWAYS_SITES_PX = 37
MIN_HEX_SHARE = {"crust": 0.02, "base": 0.002, "body": 0.0018, "shadow": 0.0005}
AMBER_HUE = (12.0, 48.0)
MAX_OFF_RAMP_SHARE = 0.004
MEAN_HUE = (24.0, 38.0)
MIN_MEAN_SATURATION = 0.5
CRACK_LUMA = 0.22
LIP_PROBE_PX = 6
MIN_LIP_CONTRAST = 0.03
MIN_LUMA_SPREAD = 0.2
COLD_LIMIT = 1 / 8
SPARK_AREA_PX = np.pi * glint_sparks.RADIUS_PX**2
COLD_AREA_RANGE = (0.3, 1.8)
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


def check_mask(name, mask):
    failures = []
    rgb = np.repeat(mask[..., 3:4], 3, axis=2)
    failures += check_pixels.check_seams(name, mask[..., :3]) + check_pixels.check_wrap_step(name, mask[..., :3])
    if not set(np.unique(mask[..., 3]).tolist()) <= {0, glint_sparks.COLD_ALPHA, glint_sparks.WARM_ALPHA}:
        failures.append(f"{name}: alpha holds values other than none, warm or cold sparks")
    return failures + check_pixels.check_wrap_step(f"{name} alpha", rgb)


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
    return failures + stage_failures(images)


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


def with_alpha(mask, alpha):
    changed = mask.copy()
    changed[..., 3] = alpha
    return changed


def all_cold(mask):
    return with_alpha(mask, np.where(mask[..., 3] > 0, glint_sparks.COLD_ALPHA, 0))


def without_scuffs(mask):
    changed = mask.copy()
    changed[..., 2] = 0
    return changed


def mask_variants(images):
    masks = {stage: images[f"glint-mask-{stage}"] for stage in palette.STAGES}
    crystal_spent = masks["spent"].copy()
    crystal_spent[..., 0] = 90
    swapped = masks["full"].copy()
    swapped[..., [0, 3]] = masks["full"][..., [3, 0]]
    rolled = {stage: with_alpha(masks[stage], np.roll(masks[stage][..., 3], SIDEWAYS_SITES_PX, axis=1)) for stage in ("full", "medium", "thin")}
    return {
        "full and medium masks swapped": {"glint-mask-full": masks["medium"], "glint-mask-medium": masks["full"]},
        "spent mask holds crystal": {"glint-mask-spent": crystal_spent},
        "thin mask copy of full (stages not readable)": {"glint-mask-thin": masks["full"]},
        "thin mask sparks of the full mask (too much sparkle)": {"glint-mask-thin": with_alpha(masks["thin"], masks["full"][..., 3])},
        "mask channels swapped (red and alpha)": {"glint-mask-full": swapped},
        **{f"{stage} mask sparks rolled sideways off the crystals": {f"glint-mask-{stage}": mask} for stage, mask in rolled.items()},
        **{f"{stage} mask sparks all cold": {f"glint-mask-{stage}": all_cold(masks[stage])} for stage in ("medium", "thin")},
        **{f"{stage} mask without scuff grain": {f"glint-mask-{stage}": without_scuffs(masks[stage])} for stage in ("medium", "thin", "spent")},
        "mask not periodic (resampled by 0.9)": {"glint-mask-medium": resampled(masks["medium"], 0.9)},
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


def code_variants():
    tint = glint_shader.stage_tinted
    hex_rgb = np.array(palette.hex_to_srgb(palette.STAGE_TINTS["full"])) * 255.0
    return {
        "stage composite without the luma shoulder": mock.patch.object(glint_shader, "shoulder", lambda encoded: encoded),
        "stage composite sparks recoloured to the stage hex": mock.patch.object(glint_shader, "spark_colours", lambda alpha: np.broadcast_to(hex_rgb, (*alpha.shape, 3))),
        "thin tiles with an unbounded cover swing": mock.patch.dict(glint_shader.STAGE_COVER, {"thin": (0.45, 1.6, 0.5)}),
        "lip band four times as long": mock.patch.object(glint_world, "LIP_LENGTH_PX", 4 * glint_world.LIP_LENGTH_PX),
        "lip footprint that includes spent ground": mock.patch.object(glint_world, "CRUST_STAGES", palette.STAGES),
        "stage composite tint drifted by 5 percent": mock.patch.object(glint_shader, "stage_tinted", lambda relief, stage: tint(relief, stage) * 0.95),
    }


def selftest(images, quiet):
    missed = []
    variants = {**albedo_variants(images), **mask_variants(images), **normal_variants(images)}
    for label, replaced in variants.items():
        failures = quiet(glint_failures, {**images, **replaced})
        print(f"SELFTEST {label}: {'caught' if failures else 'MISSED'} {failures[:2]}")
        if not failures:
            missed.append(label)
    for label, patch in code_variants().items():
        with patch:
            failures = quiet(glint_failures, images)
        print(f"SELFTEST {label}: {'caught' if failures else 'MISSED'} {failures[:2]}")
        if not failures:
            missed.append(label)
    return missed
