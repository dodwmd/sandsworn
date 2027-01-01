"""Tile grids of stage names (None is bare sand) shared by the field renders and the composite checks."""

import numpy as np

import render

PREVIEW_BOX = (20, 18, 32, 24)
STAGE_PANEL_TILES = 6
FIELD_RADII = (13.0, 9.5)
EDGE_JITTER = 0.14
SPENT_SHARE = 0.1
STAGE_RINGS = ((0.45, "full"), (0.72, "medium"), (1.0, "thin"))
LIP_GRID = (12, 8)
LIP_FIELD_TILES = range(1, 7)
LIP_SPENT_TILES = range(8, 10)


def stage_panel_grid(stage):
    size, margin = STAGE_PANEL_TILES, 1
    return [[stage if margin <= x < size - margin and margin <= y < size - margin else None for x in range(size)] for y in range(size)]


def stage_for(x, y, centre):
    dx, dy = (x - centre[0]) / FIELD_RADII[0], (y - centre[1]) / FIELD_RADII[1]
    reach = np.hypot(dx, dy) + (render.hash2(x, y, 3) - 0.5) * 2.0 * EDGE_JITTER
    if reach > 1.0:
        return None
    if render.hash2(x, y, 4) < SPENT_SHARE and reach > 0.2:
        return "spent"
    return next(stage for limit, stage in STAGE_RINGS if reach <= limit)


def preview_grid():
    _, _, width, height = PREVIEW_BOX
    centre = (width / 2 - 0.5, height / 2 - 0.5)
    return [[stage_for(x, y, centre) for x in range(width)] for y in range(height)]


def lip_grid():
    """A full core in a medium ring in a thin ring, with a spent block to its east: the lip must follow only the crust's east edge."""
    width, height = LIP_GRID
    grid = [[None] * width for _ in range(height)]
    for y in LIP_FIELD_TILES:
        for x in LIP_FIELD_TILES:
            reach = max(abs(x - 3.5), abs(y - 3.5))
            grid[y][x] = "full" if reach <= 0.5 else "medium" if reach <= 1.5 else "thin"
        for x in LIP_SPENT_TILES:
            grid[y][x] = "spent"
    return grid
