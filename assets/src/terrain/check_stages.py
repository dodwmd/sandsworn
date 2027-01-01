"""Checks on the stage composites (what the shader draws for each stage over 8 by 8 tiles of sand) and on the spark sites.

The composite is the numpy reference in glint_shader.py. The luma cap and the cold sparks of the albedo must survive the
stage tint, the covered-area mean must be the stage hex of art bible 1.5, and every spark site must sit on a crystal.
"""

import numpy as np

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
TINT_TOLERANCE = 12.0
SITE_WINDOW_PX = 4
SITE_LUMA_SHARE = 0.95
CRYSTAL_SITE_MIN = 0.25
SITES_ON_CRYSTAL = 0.98
COLD_AREA_RANGE = (0.8, 1.2)


def cold_mask(hue, saturation, value):
    return (hue >= COLD_HUE[0]) & (hue <= COLD_HUE[1]) & (saturation > 0.05) & (value > 0.4)


def composites(images):
    """{stage: (RGB float 0..255, crust cover)} over COMPOSITE_TILES squared tiles."""
    masks = {stage: images[f"glint-mask-{stage}"] for stage in palette.STAGES}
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
    if not (sparks[0] > sparks[1] > sparks[2] > sparks[3] == 0 and sparks[2] <= 0.4 * sparks[0]):
        failures.append("glint masks: spark sites do not thin out to a quarter and none when spent")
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
        if cold_texels == 0 or area == 0 or area > COLD_AREA_RANGE[1] * cold_texels:
            failures.append(f"glint: {stage} composite lost its cold sparks or paints too many")
    return failures


def site_corners(alpha):
    present = alpha > 0
    return np.argwhere(present & ~np.roll(present, 1, axis=0) & ~np.roll(present, 1, axis=1))


def check_sites(albedo, full_mask):
    """Each spark site of the full mask has a spark disc in the albedo at the capped luma and stands on a crystal."""
    factor = albedo.shape[0] // full_mask.shape[0]
    spark_luma = glint_art.PEAK_LUMA * glint_sparks.CAP_SCALE
    corners = site_corners(full_mask[..., 3])
    bright = lit = 0
    for row, column in corners:
        window = albedo[row * factor : row * factor + SITE_WINDOW_PX, column * factor : column * factor + SITE_WINDOW_PX]
        bright += int(luma(window).max() >= SITE_LUMA_SHARE * spark_luma)
        lit += int(full_mask[row : row + 2, column : column + 2, 0].max() / 255.0 >= CRYSTAL_SITE_MIN)
    print(f"GLINT sites: {len(corners)} sites, {bright} with a spark disc, {lit} on a crystal")
    failures = []
    if bright < SITES_ON_CRYSTAL * len(corners):
        failures.append("glint: spark sites in the mask have no spark disc in the albedo")
    if lit < SITES_ON_CRYSTAL * len(corners):
        failures.append("glint: spark sites in the mask are not on a crystal")
    return failures


def stage_failures(images):
    masks = {stage: images[f"glint-mask-{stage}"] for stage in palette.STAGES}
    layers = composites(images)
    failures = check_stage_order(masks, layers) + check_stage_colours(layers) + check_stage_tints(layers)
    return failures + check_composite_luma(layers) + check_composite_cold(masks, layers) + check_sites(images["glint"], masks["full"])
