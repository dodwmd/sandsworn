"""Depletion stage masks (art bible 1.5, 5.4): per-texel detail only; the large breakup is world-space (glint_shader.py).

One 256 px RGBA mask per stage covers 2 by 2 tiles at 128 px per tile, sampled with a plain repeat, so the four 128 px
quadrants are four different tile layouts and adjacent tiles never share one. Channels:
  R crystal height as a fraction of the full 0.12 tile (before the shader multiplies by the crust cover)
  G crust threshold: the rank of the texel in the crust grain, 0 where the crust holds longest, 0 everywhere when full
  B scuff grain that the shader multiplies by the world wear paths and stain
  A spark sites: 255 warm, 128 cold, 0 none (glint_sparks)
"""

import numpy as np

from periodic import box_down, smoothstep

MASK_FACTOR = 4
CLUSTER_KEPT = (0.3, 0.38)
SHARD_AMPLITUDE = 0.2
GRAIN_SHARE = 0.75


def uniform_rank(values):
    """Each value replaced by its rank in 0..1, so every threshold keeps the same share of texels."""
    order = np.argsort(values.ravel(), kind="stable")
    ranks = np.empty(values.size, dtype=np.float32)
    ranks[order] = np.arange(values.size, dtype=np.float32) / (values.size - 1)
    return ranks.reshape(values.shape)


def crust_threshold(rosette, macro, cluster_weight):
    grain = GRAIN_SHARE * macro[..., 1] + (1.0 - GRAIN_SHARE) * (1.0 - cluster_weight) * rosette[..., 2] + cluster_weight * rosette[..., 1]
    return uniform_rank(grain)


def medium_crystal(height, cluster):
    return height * (0.12 + 0.38 * smoothstep(*CLUSTER_KEPT, cluster))


def thin_shards(rosette):
    return SHARD_AMPLITUDE * smoothstep(0.62, 0.68, rosette[..., 2])


def scuff_grain(macro):
    return 0.45 + 0.55 * smoothstep(0.38, 0.62, macro[..., 1])


def stage_fields(height, rosette, macro):
    """Return {stage: (R, G, B)} at full resolution."""
    zero = np.zeros_like(height)
    scuff = scuff_grain(macro)
    return {
        "full": (height, zero, zero),
        "medium": (medium_crystal(height, rosette[..., 1]), crust_threshold(rosette, macro, 0.0), scuff),
        "thin": (thin_shards(rosette), crust_threshold(rosette, macro, 0.3), scuff),
        "spent": (zero, zero, scuff),
    }


def mask_grain(red_green_blue):
    return box_down(red_green_blue[1], MASK_FACTOR)


def mask_pixels(red_green_blue, alpha):
    packed = np.stack([box_down(channel, MASK_FACTOR) for channel in red_green_blue], axis=-1)
    return np.concatenate([np.floor(np.clip(packed, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8), alpha[..., None]], axis=-1)
