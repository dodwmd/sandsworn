"""Depletion stage masks (art bible 1.5, 5.4) and the stage composite used by the renders and the checks.

One 256 px RGBA mask per stage covers 2 by 2 tiles, so each 128 px quadrant is a different tile layout; the four
quadrants differ and the shader picks one by tile coordinate parity, so adjacent tiles never repeat a layout.
Channels, identical in all four masks:
  R crystal height as a fraction of the full 0.12 tile
  G crust footprint (1 where the salt-pan crust covers the sand)
  B wear: scuffed paths where harvesters turned, and the faint stain of a spent tile
  A spark sites: 255 warm, 128 cold, 0 none (glint_sparks)
"""

import numpy as np

import palette
from periodic import box_down, smoothstep

MASK_FACTOR = 4
PATH_WIDTH = 0.018
CLUSTER_KEPT = (0.3, 0.38)
WEAR_DARKENING = 0.22
STAIN_SHARE = 0.55


def paths(wear_noise, levels, width):
    along = np.zeros_like(wear_noise)
    for level in levels:
        along = np.maximum(along, 1.0 - smoothstep(0.0, width, np.abs(wear_noise - level)))
    return along


def medium_stage(height, cluster, macro):
    kept = smoothstep(*CLUSTER_KEPT, cluster)
    holes = smoothstep(0.53, 0.57, 0.6 * macro[..., 1] + 0.4 * macro[..., 0])
    crystal = height * (0.12 + 0.38 * kept)
    return crystal, 1.0 - 0.9 * holes, 0.8 * paths(macro[..., 2], (0.5,), PATH_WIDTH)


def thin_stage(rosette, macro):
    footprint = smoothstep(0.5, 0.54, 0.65 * macro[..., 0] + 0.35 * macro[..., 1])
    shards = smoothstep(0.62, 0.68, rosette[..., 2]) * 0.2 * footprint
    return shards, footprint, 0.9 * paths(macro[..., 2], (0.5, 0.4), 1.4 * PATH_WIDTH)


def spent_stage(macro):
    stain = 0.35 * smoothstep(0.4, 0.62, macro[..., 0])
    tracks = 0.6 * paths(macro[..., 2], (0.5, 0.4), PATH_WIDTH)
    zero = np.zeros_like(stain)
    return zero, zero, np.maximum(stain, tracks)


def stage_fields(height, rosette, macro):
    """Return {stage: (R, G, B)} at full resolution."""
    return {
        "full": (height, np.ones_like(height), np.zeros_like(height)),
        "medium": medium_stage(height, rosette[..., 1], macro),
        "thin": thin_stage(rosette, macro),
        "spent": spent_stage(macro),
    }


def mask_pixels(red_green_blue, alpha):
    packed = np.stack([box_down(channel, MASK_FACTOR) for channel in red_green_blue], axis=-1)
    return np.concatenate([np.floor(np.clip(packed, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8), alpha[..., None]], axis=-1)


def stage_tinted(glint, stage):
    """The albedo relief carried in the stage vertex colour: luma of the albedo over its mean, times the stage hex."""
    luma = glint @ np.array([0.2126, 0.7152, 0.0722])
    stage_rgb = np.array(palette.hex_to_srgb(palette.STAGE_TINTS[stage])) * 255.0
    return np.clip(stage_rgb * (luma / luma.mean())[..., None], 0.0, 255.0)


def stage_ground(sand, glint, mask, stage):
    """Composite one 2 by 2 tile area at 128 px per tile: sand, glint albedo tinted for the stage, wear, spent stain. RGB float 0..255."""
    weights = mask.astype(np.float32) / 255.0
    cover = np.maximum(weights[..., 0], weights[..., 1])[..., None]
    wear = weights[..., 2][..., None]
    tinted = stage_tinted(glint, stage)
    ground = sand * (1.0 - cover) + tinted * cover
    if stage == "spent":
        stain = np.array(palette.hex_to_srgb(palette.STAGE_TINTS["spent"])) * 255.0
        return ground * (1.0 - STAIN_SHARE * wear) + stain * STAIN_SHARE * wear
    return ground * (1.0 - WEAR_DARKENING * wear * cover)
