"""Checks on the crust cover each tile of a stage keeps.

Art bible 1.5 reads a stage from colour and pattern alone, so each stage keeps a bounded share of crust in every tile,
however the world noise moves the shape.
"""

import numpy as np

import glint_shader
import palette
from glint_shader import TILE_PX

COVER_TILES = 24
TILE_COVER_BOUNDS = {"full": (0.99, 1.0), "medium": (0.5, 0.9), "thin": (0.15, 0.65), "spent": (0.0, 0.0)}
MIN_STAGE_COVER_GAP = 0.2


def cover_field(mask, stage):
    """Crust cover of the reference shader over COVER_TILES squared tiles of one stage."""
    threshold = np.tile(mask[..., 1] / 255.0, (COVER_TILES // 2, COVER_TILES // 2))
    return glint_shader.crust_cover(threshold, stage, glint_shader.world_fields((0, 0), threshold.shape))


def tile_covers(mask, stage):
    blocks = cover_field(mask, stage).reshape(COVER_TILES, TILE_PX, COVER_TILES, TILE_PX)
    return blocks.mean(axis=(1, 3)).ravel()


def outside_bounds(stage, spread):
    low, high = TILE_COVER_BOUNDS[stage]
    lowest, p5, _, p95, highest = spread
    if stage in ("full", "spent"):
        return lowest < low or highest > high
    return p5 < low or p95 > high


def check_tile_covers(masks):
    spread = {stage: np.percentile(tile_covers(masks[stage], stage), (0, 5, 50, 95, 100)) for stage in palette.STAGES}
    print("GLINT tile cover min/p5/p50/p95/max " + ", ".join(f"{stage} {np.round(values, 2).tolist()}" for stage, values in spread.items()))
    failures = [f"glint: {stage} tiles keep {values[1]:.2f} to {values[3]:.2f} of their crust, outside {TILE_COVER_BOUNDS[stage]}" for stage, values in spread.items() if outside_bounds(stage, values)]
    medians = [spread[stage][2] for stage in palette.STAGES]
    if not all(near - far >= MIN_STAGE_COVER_GAP for near, far in zip(medians, medians[1:], strict=False)):
        failures.append("glint: the median tile cover of the stages is not spaced by 0.2")
    return failures


def field_failures(masks):
    return check_tile_covers(masks)
