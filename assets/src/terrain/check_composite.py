"""Checks on the composed glint field (glint_world.field_ground) over the preview grid and the lip grid.

The weights of the stages and bare sand must be a partition of every pixel, so the composite never falls under the value floor of
the terrain, and the leeward lip of art bible 1.4 must ring the east edge of the crust field only: on sand, within its length of
the footprint to its west, as strong as the crust share of the stage under the footprint, and never on spent ground.
"""

import numpy as np

import check_pixels
import glint_grids
import glint_world
from glint_shader import TILE_PX

PARTITION_TOLERANCE = 1e-4
LIP_VISIBLE = 0.01
LIP_BAND_PX = 10
LIP_AREA_RANGE = (0.6, 1.6)
LIP_RATIO_TOLERANCE = 0.12
CRUST_SHARE = {"full": 1.0, "medium": 0.73, "thin": 0.4}


def west_footprint(footprint):
    """Pixels with footprint within LIP_BAND_PX to their west, from plain rolls so it does not depend on glint_world's smear."""
    return np.any([np.roll(footprint, shift, axis=1) > 0 for shift in range(1, LIP_BAND_PX + 1)], axis=0)


def check_partition(name, weights):
    stacked = np.stack(list(weights.values()))
    lowest, drift = float(stacked.min()), float(np.abs(stacked.sum(axis=0) - 1.0).max())
    print(f"GLINT weights {name}: lowest {lowest:.4f}, total off 1 by at most {drift:.5f}")
    if lowest >= 0.0 and drift <= PARTITION_TOLERANCE:
        return []
    return [f"glint: the stage weights of {name} are not a partition (lowest {lowest:.3f}, total off by {drift:.3f})"]


def check_floor(name, ground):
    return check_pixels.check_value_floor(f"field {name}", glint_world.to_uint8(ground))


def east_edge_pixels(grid):
    crust = [[stage not in (None, "spent") for stage in row] for row in grid]
    edges = sum(int(here and not east) for row in crust for here, east in zip(row, row[1:] + row[:1], strict=True))
    return edges * TILE_PX


def check_lip_side(weights):
    lip = glint_world.field_lip(weights)
    stray = int(((lip > LIP_VISIBLE) & ~west_footprint(glint_world.field_footprint(weights))).sum())
    print(f"GLINT lip side: {stray} lip pixels without footprint within {LIP_BAND_PX} px to their west")
    return [f"glint: {stray} lip pixels have no footprint to their west"] if stray else []


def check_lip_area(grid, weights):
    lip = glint_world.field_lip(weights) > LIP_VISIBLE
    area = int(lip.sum())
    expected = east_edge_pixels(grid) * LIP_BAND_PX
    on_spent = int((lip & (weights["spent"] > 0.5)).sum())
    print(f"GLINT lip: {area} px against {expected} px for the field's east edge, {on_spent} px on spent ground")
    failures = []
    if not LIP_AREA_RANGE[0] * expected <= area <= LIP_AREA_RANGE[1] * expected:
        failures.append("glint: the lip is not one thin band along the east edge of the field")
    if on_spent > 0:
        failures.append("glint: the lip reaches spent ground")
    return failures


def stage_lip_strength(stage):
    lip = glint_world.field_lip(glint_world.stage_weights(glint_grids.stage_panel_grid(stage)))
    return float(lip[lip > LIP_VISIBLE].mean())


def check_lip_scaling():
    strengths = {stage: stage_lip_strength(stage) for stage in CRUST_SHARE}
    ratios = {stage: strengths[stage] / strengths["full"] for stage in strengths}
    print("GLINT lip strength against full: " + ", ".join(f"{stage} {ratio:.2f}" for stage, ratio in ratios.items()))
    return [f"glint: the {stage} lip is {ratio:.2f} of the full lip, not about {CRUST_SHARE[stage]}" for stage, ratio in ratios.items() if abs(ratio - CRUST_SHARE[stage]) > LIP_RATIO_TOLERANCE]


def grid_failures(name, grid, textures):
    weights = glint_world.stage_weights(grid)
    failures = check_partition(name, weights) + check_floor(name, glint_world.field_ground(textures, grid))
    return failures + check_lip_side(weights)


def composite_failures(images):
    textures = glint_world.glint_set(images)
    failures = check_lip_scaling()
    lip_grid = glint_grids.lip_grid()
    failures += check_lip_area(lip_grid, glint_world.stage_weights(lip_grid))
    for name, grid in {"preview": glint_grids.preview_grid(), "lip grid": lip_grid}.items():
        failures += grid_failures(name, grid, textures)
    return failures
