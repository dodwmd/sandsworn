"""Checks on the stage composites (what the shader draws for each stage over 8 by 8 tiles of sand) and on the spark sites.

The composite is the numpy reference in glint_shader.py. The luma cap and the cold sparks of the albedo must survive the
stage tint, the covered-area mean must be the stage hex of art bible 1.5, the sparkle that stays visible after the cover must
follow the stage shares of 1.5, and every spark site of every mask must sit on a spark disc and a crystal. The cover bounds
and the lip are in check_field.py.
"""

import numpy as np

import check_field
import glint_art
import glint_sparks
import palette
from check_pixels import hue_saturation_value, luma
from glint_world import GlintSet, sand_ground, uniform_layer

COMPOSITE_TILES = 8
REPEATS = COMPOSITE_TILES // 2
COLD_HUE = (165.0, 205.0)
FULL_COVER = 0.999
COVERED = 0.5
LUMA_EPSILON = 1.5 / 255.0
MIN_STAGE_GAP = 14.0
MIN_SATURATION_STEP = 0.03
TINT_TOLERANCE = 4.0
SITE_WINDOW_PX = 4
SITE_LUMA_SHARE = 0.95
CRYSTAL_SITE_MIN = 0.25
SITES_ON_CRYSTAL = 0.98
MAX_COLD_AREA_RATIO = 1.2
VISIBLE_SPARK_SHARE = {"medium": (0.45, 0.75), "thin": (0.19, 0.31)}
COLD_LIMIT = 1 / 8
MIN_SCUFF_SHARE = 0.5


def cold_mask(hue, saturation, value):
    return (hue >= COLD_HUE[0]) & (hue <= COLD_HUE[1]) & (saturation > 0.05) & (value > 0.4)


def composites(images, sparks=True):
    """{stage: (RGB float 0..255, crust cover)} over COMPOSITE_TILES squared tiles, with or without the spark sites."""
    masks = {stage: images[f"glint-mask-{stage}"] for stage in palette.STAGES}
    if not sparks:
        masks = {stage: np.concatenate([mask[..., :3], np.zeros_like(mask[..., 3:])], axis=-1) for stage, mask in masks.items()}
    textures = GlintSet(images["glint"], masks, images["sand-open"])
    base = sand_ground(textures.sand, COMPOSITE_TILES, COMPOSITE_TILES)
    return {stage: uniform_layer(textures, stage, base) for stage in palette.STAGES}


def count_blocks(alpha, value):
    present = alpha == value
    corners = present & ~np.roll(present, 1, axis=0) & ~np.roll(present, 1, axis=1)
    return int(corners.sum())


def spark_count(mask):
    return count_blocks(mask[..., 3], glint_sparks.WARM_ALPHA) + count_blocks(mask[..., 3], glint_sparks.COLD_ALPHA)


def check_stage_order(masks, layers):
    covers = [layers[stage][1] for stage in palette.STAGES]
    crust = [float(cover.mean()) for cover in covers]
    crystal = [float((np.tile(masks[stage][..., 0], (REPEATS, REPEATS)) / 255.0 * cover).mean()) for stage, cover in zip(palette.STAGES, covers, strict=True)]
    sparks = [spark_count(masks[stage]) for stage in palette.STAGES]
    print(f"GLINT stages: crystal {np.round(crystal, 3).tolist()}, crust {np.round(crust, 3).tolist()}, sparks {sparks}")
    failures = []
    if not (crystal[0] > crystal[1] > crystal[2] > crystal[3] == 0.0):
        failures.append("glint masks: crystal share does not fall full > medium > thin > spent = 0")
    if masks["spent"][..., :2].any():
        failures.append("glint masks: the spent mask holds crystal or crust")
    if not (crust[0] > 0.97 and crust[0] > crust[1] > crust[2] > crust[3] == 0.0):
        failures.append("glint masks: crust share does not fall full > medium > thin > spent = 0")
    if not (sparks[0] > sparks[1] > sparks[2] > sparks[3] == 0):
        failures.append("glint masks: spark sites do not thin out and vanish when spent")
    return failures


def covered_mean(layer, cover):
    area = cover > COVERED
    return layer[area].mean(axis=0) if area.any() else layer.reshape(-1, 3).mean(axis=0)


def mean_saturation(rgb):
    return float(hue_saturation_value(rgb[None, :].astype(np.float32))[1][0])


def check_stage_colours(layers):
    means = {stage: layer.reshape(-1, 3).mean(axis=0) for stage, (layer, _) in layers.items()}
    saturations = {stage: mean_saturation(mean) for stage, mean in means.items()}
    print(f"GLINT stage colour: mean saturation {np.round(list(saturations.values()), 3).tolist()}, " + ", ".join(f"{s} {m.round(0).tolist()}" for s, m in means.items()))
    failures = []
    for near, far in zip(palette.STAGES, palette.STAGES[1:], strict=False):
        gap = float(np.linalg.norm(means[near] - means[far]))
        if gap < MIN_STAGE_GAP or saturations[near] - saturations[far] < MIN_SATURATION_STEP:
            failures.append(f"glint: stages {near} and {far} are not readable by colour alone (gap {gap:.1f})")
    return failures


def check_stage_tints(layers):
    failures = []
    for stage in palette.STAGES[:3]:
        layer, cover = layers[stage]
        mean, target = covered_mean(layer, cover), np.array(palette.hex_to_srgb(palette.STAGE_TINTS[stage])) * 255.0
        print(f"GLINT tint {stage}: covered mean {mean.round(0).tolist()} against #{palette.STAGE_TINTS[stage]}")
        if np.abs(mean - target).max() > TINT_TOLERANCE:
            failures.append(f"glint: {stage} covered-area mean is not the stage hex #{palette.STAGE_TINTS[stage]}")
    return failures


def check_composite_luma(layers):
    peaks = {stage: float(luma(layer[cover >= FULL_COVER]).max()) for stage, (layer, cover) in layers.items() if (cover >= FULL_COVER).any()}
    print(f"GLINT composite peak luma {({stage: round(peak, 3) for stage, peak in peaks.items()})}, cap {glint_art.PEAK_LUMA:.3f}")
    over = [stage for stage, peak in peaks.items() if peak > glint_art.PEAK_LUMA + LUMA_EPSILON]
    return [f"glint: {stage} composite passes the luma cap" for stage in over]


def check_composite_cold(masks, layers):
    failures = []
    for stage in palette.STAGES[:3]:
        layer, _ = layers[stage]
        cold_texels = int((masks[stage][..., 3] == glint_sparks.COLD_ALPHA).sum()) * REPEATS**2
        area = int(cold_mask(*hue_saturation_value(layer)).sum())
        print(f"GLINT composite cold {stage}: {area} cold pixels from {cold_texels} cold mask texels")
        if cold_texels == 0 or area == 0 or area > MAX_COLD_AREA_RATIO * cold_texels:
            failures.append(f"glint: {stage} composite lost its cold sparks or paints too many")
    return failures


def spark_weights(images, layers):
    """Rendered sparkle per stage: how far the sparks move the composite away from the same composite without them."""
    bare = composites(images, sparks=False)
    return {stage: float(np.abs(layers[stage][0] - bare[stage][0]).sum()) / 255.0 for stage in palette.STAGES}


def check_visible_sparks(images, layers):
    weights = spark_weights(images, layers)
    shares = {stage: weights[stage] / weights["full"] for stage in ("medium", "thin")}
    print(f"GLINT visible sparkle against full: {({stage: round(share, 3) for stage, share in shares.items()})}")
    return [f"glint: {stage} visible sparkle is {share:.2f} of full, not {VISIBLE_SPARK_SHARE[stage]}" for stage, share in shares.items() if not VISIBLE_SPARK_SHARE[stage][0] <= share <= VISIBLE_SPARK_SHARE[stage][1]]


def site_corners(alpha):
    present = alpha > 0
    return np.argwhere(present & ~np.roll(present, 1, axis=0) & ~np.roll(present, 1, axis=1))


def check_sites(name, albedo, full_mask, mask):
    """Each spark site of the mask has a spark disc in the albedo at the capped luma and stands on a crystal of the full mask."""
    factor = albedo.shape[0] // mask.shape[0]
    spark_luma = glint_art.PEAK_LUMA * glint_sparks.CAP_SCALE
    corners = site_corners(mask[..., 3])
    bright = lit = 0
    for row, column in corners:
        window = albedo[row * factor : row * factor + SITE_WINDOW_PX, column * factor : column * factor + SITE_WINDOW_PX]
        bright += int(luma(window).max() >= SITE_LUMA_SHARE * spark_luma)
        lit += int(full_mask[row : row + 2, column : column + 2, 0].max() / 255.0 >= CRYSTAL_SITE_MIN)
    print(f"GLINT sites {name}: {len(corners)} sites, {bright} with a spark disc, {lit} on a crystal")
    failures = []
    if bright < SITES_ON_CRYSTAL * len(corners):
        failures.append(f"{name}: spark sites have no spark disc in the albedo")
    if lit < SITES_ON_CRYSTAL * len(corners):
        failures.append(f"{name}: spark sites are not on a crystal")
    return failures


def check_mask_sparks(name, mask):
    cold, warm = count_blocks(mask[..., 3], glint_sparks.COLD_ALPHA), count_blocks(mask[..., 3], glint_sparks.WARM_ALPHA)
    if cold > COLD_LIMIT * (cold + warm):
        return [f"{name}: {cold} cold sparks of {cold + warm} breaks the 1 in 8 rule"]
    return []


def check_scuffs(masks):
    return [f"glint-mask-{stage}: scuff grain is missing" for stage in ("medium", "thin", "spent") if (masks[stage][..., 2] > 0).mean() < MIN_SCUFF_SHARE]


def site_failures(images, masks):
    failures = check_scuffs(masks)
    for stage in palette.STAGES[:3]:
        failures += check_sites(f"glint-mask-{stage}", images["glint"], masks["full"], masks[stage]) + check_mask_sparks(f"glint-mask-{stage}", masks[stage])
    return failures


def stage_failures(images):
    masks = {stage: images[f"glint-mask-{stage}"] for stage in palette.STAGES}
    layers = composites(images)
    failures = check_stage_order(masks, layers) + check_stage_colours(layers) + check_stage_tints(layers)
    failures += check_composite_luma(layers) + check_composite_cold(masks, layers) + check_visible_sparks(images, layers)
    return failures + site_failures(images, masks) + check_field.field_failures(masks)
