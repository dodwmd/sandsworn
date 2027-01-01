"""Checks on the field scale of the stages: the crust cover each tile keeps, and the leeward lip around the whole field.

Art bible 1.5 reads a stage from colour and pattern alone, so each stage keeps a bounded share of crust in every tile,
however the world noise moves the shape. Art bible 1.4 puts a thin lip on the leeward edge of the field, not behind shards.
"""

import numpy as np

import glint_shader
import glint_world
import palette
from glint_shader import TILE_PX

COVER_TILES = 24
TILE_COVER_BOUNDS = {"full": (0.99, 1.0), "medium": (0.5, 0.9), "thin": (0.15, 0.65), "spent": (0.0, 0.0)}
MIN_STAGE_COVER_GAP = 0.2
LIP_GRID = (12, 8)
LIP_FIELD_TILES = range(1, 7)
LIP_SPENT_TILES = range(8, 10)
LIP_BAND_PX = 10
LIP_AREA_RANGE = (0.4, 1.4)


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


def lip_grid():
    width, height = LIP_GRID
    grid = [[None] * width for _ in range(height)]
    for y in LIP_FIELD_TILES:
        for x in LIP_FIELD_TILES:
            reach = max(abs(x - 3.5), abs(y - 3.5))
            grid[y][x] = "full" if reach <= 0.5 else "medium" if reach <= 1.5 else "thin"
        for x in LIP_SPENT_TILES:
            grid[y][x] = "spent"
    return grid


def east_edge_pixels(grid):
    crust = [[stage not in (None, "spent") for stage in row] for row in grid]
    edges = sum(int(here and not east) for row in crust for here, east in zip(row, row[1:] + row[:1], strict=True))
    return edges * TILE_PX


def check_lip():
    grid = lip_grid()
    weights = glint_world.stage_weights(grid)
    lip = glint_world.field_lip(weights)
    expected = east_edge_pixels(grid) * LIP_BAND_PX
    on_spent = float((lip * (weights["spent"] > 0.5)).sum())
    print(f"GLINT lip: {lip.sum():.0f} px against {expected} px for the field's east edge, {on_spent:.0f} px on spent ground")
    failures = []
    if not LIP_AREA_RANGE[0] * expected <= lip.sum() <= LIP_AREA_RANGE[1] * expected:
        failures.append("glint: the lip is not one thin band along the east edge of the field")
    if on_spent > 0:
        failures.append("glint: the lip reaches spent ground")
    return failures


def field_failures(masks):
    return check_tile_covers(masks) + check_lip()
