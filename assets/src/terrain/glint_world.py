"""Compose one glint stage over sand from the textures: per-tile stage masks in world-space breakup.

Everything here is numpy at 128 px per tile, the texel density of the ground textures (art bible 5.1).
A tile takes the mask quadrant of its coordinate parity, so neighbours never share a layout (1.4); how much crust a tile
keeps comes from the world fields of glint_shader, so the pattern does not repeat every 2 tiles.
"""

import numpy as np

from glint_shader import TILE_PX, relief_ratio, stage_ground, world_fields
from periodic import box_down

SAND_REPEAT_TILES = 4


class GlintSet:
    """Textures needed to compose a field: albedo relief and masks at 128 px per tile, sand at 128 px per tile."""

    def __init__(self, albedo, masks, sand):
        self.relief = relief_ratio(box_down(albedo.astype(np.float32), albedo.shape[0] // (2 * TILE_PX)))
        self.masks = masks
        self.sand = sand.astype(np.float32)


def quadrant(array, tile_x, tile_y):
    row, column = (tile_y % 2) * TILE_PX, (tile_x % 2) * TILE_PX
    return array[row : row + TILE_PX, column : column + TILE_PX]


def sand_ground(sand, tiles_x, tiles_y):
    repeats = (tiles_y // SAND_REPEAT_TILES + 1, tiles_x // SAND_REPEAT_TILES + 1, 1)
    return np.tile(sand, repeats)[: tiles_y * TILE_PX, : tiles_x * TILE_PX]


def uniform_layer(textures, stage, base):
    """The whole ground composited as one stage over the sand underneath: (RGB float 0..255, crust cover)."""
    tiles_y, tiles_x = base.shape[0] // TILE_PX, base.shape[1] // TILE_PX
    fields = world_fields((0, 0), base.shape[:2])
    layer, cover = base.copy(), np.zeros(base.shape[:2], dtype=np.float32)
    for tile_y in range(tiles_y):
        for tile_x in range(tiles_x):
            box = np.s_[tile_y * TILE_PX : (tile_y + 1) * TILE_PX, tile_x * TILE_PX : (tile_x + 1) * TILE_PX]
            mask = quadrant(textures.masks[stage], tile_x, tile_y)
            layer[box], cover[box] = stage_ground(base[box], quadrant(textures.relief, tile_x, tile_y), mask, stage, {name: field[box] for name, field in fields.items()})
    return layer, cover
