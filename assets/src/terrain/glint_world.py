"""Compose glint fields on sand from the textures: per-tile stage masks in world-space breakup, a noise-warped field edge and the leeward lip of the field.

Everything here is numpy at 128 px per tile, the texel density of the ground textures (art bible 5.1).
A tile takes the mask quadrant of its coordinate parity, so neighbours never share a layout (1.4); how much crust a tile
keeps comes from the world fields of glint_shader, so the pattern does not repeat every 2 tiles.
"""

import numpy as np

import palette
from glint_shader import TILE_PX, WARP_OCTAVES, WARP_SEED, relief_ratio, stage_ground, world_fields, world_noise, world_positions
from periodic import blur, box_down, smear_east, smoothstep

EDGE_BLUR_PX = 26.0
EDGE_WARP = 0.4
LIP_LENGTH_PX = 10
LIP_SHARE = 0.55
LIP_DARKENING = 0.8
FIELD_WEIGHT_MIN = 0.5
EDGE_BLUR_PX = 26.0
EDGE_WARP = 0.4
PRESENCE_MIN_TOTAL = 0.25 - EDGE_WARP / 2
LIP_LENGTH_PX = 10
LIP_SHARE = 0.55
LIP_DARKENING = 0.8
LIP_STAGE_SHARE = {"full": 1.0, "medium": 0.73, "thin": 0.4}
FIELD_WEIGHT_MIN = 0.5
SAND_REPEAT_TILES = 4
CRUST_STAGES = tuple(stage for stage in palette.STAGES if stage != "spent")
CRUST_STAGES = tuple(stage for stage in palette.STAGES if stage != "spent")


class GlintSet:
    """Textures needed to compose a field: albedo relief and masks at 128 px per tile, sand at 128 px per tile."""

    def __init__(self, albedo, masks, sand):
        self.relief = relief_ratio(box_down(albedo.astype(np.float32), albedo.shape[0] // (2 * TILE_PX)))
        self.masks = masks
        self.sand = sand.astype(np.float32)


def glint_set(images):
    masks = {stage: images[f"glint-mask-{stage}"] for stage in palette.STAGES}
    return GlintSet(images["glint"], masks, images["sand-open"])


def to_uint8(ground):
    return np.floor(np.clip(ground, 0.0, 255.0) + 0.5).astype(np.uint8)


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


def edge_warp(shape):
    x, y = world_positions((0, 0), shape)
    return EDGE_WARP * (world_noise(x, y, WARP_SEED, WARP_OCTAVES) - 0.5)


def stage_blurs(stage_grid):
    """Per stage, the tile indicator blurred by a Gaussian of EDGE_BLUR_PX: the only input of the weights that the terrain mesh bakes."""
    blurs = {}
    for stage in palette.STAGES:
        tiles = np.array([[kind == stage for kind in row] for row in stage_grid], dtype=np.float32)
        blurs[stage] = np.clip(blur(np.kron(tiles, np.ones((TILE_PX, TILE_PX), dtype=np.float32)), EDGE_BLUR_PX), 0.0, 1.0)
    return blurs


def sand_remainder(stage_weights):
    return np.maximum(1.0 - sum(stage_weights.values()), 0.0)


def stage_weights(stage_grid):
    """A partition of each pixel into the four stages and bare sand: the weights are never negative and always total 1.

    The field presence is a warped smoothstep of the total blur, so it is 0 wherever the total is under PRESENCE_MIN_TOTAL;
    the stage shares are the blurs over that total, so a stage weight is presence times a share of at most 1, and bare sand is what remains.
    """
    blurs = stage_blurs(stage_grid)
    shape = next(iter(blurs.values())).shape
    total = sum(blurs.values())
    presence = smoothstep(0.25, 0.75, total + edge_warp(shape))
    weights = {stage: presence * blurs[stage] / np.maximum(total, PRESENCE_MIN_TOTAL) for stage in palette.STAGES}
    return {**weights, None: sand_remainder(weights)}


def field_footprint(weights):
    """Where the crust field stands: the pixels that are mostly a stage with crust, holes included; spent tiles and bare sand are outside."""
    return (sum(weights[stage] for stage in CRUST_STAGES) >= FIELD_WEIGHT_MIN).astype(np.float32)


def footprint_strength(weights):
    """Crust share of the stage under the footprint: 1 where the field is full, about 0.7 medium, about 0.4 thin, 0 outside the footprint."""
    return field_footprint(weights) * sum(weights[stage] * LIP_STAGE_SHARE[stage] for stage in CRUST_STAGES)


def field_lip(weights):
    """The thin wind-packed band east of the field footprint, on sand only, as strong as the crust share to its west: none behind single shards and none on spent ground."""
    inside = field_footprint(weights)
    downwind = smear_east(footprint_strength(weights), LIP_LENGTH_PX)
    return np.clip(downwind, 0.0, 1.0) * (1.0 - inside) * (1.0 - weights["spent"])


def field_ground(textures, stage_grid):
    """RGB float 0..255 for a tile grid of stage names (None is bare sand): blended stages, warped edge, dark lip east of the field."""
    tiles_y, tiles_x = len(stage_grid), len(stage_grid[0])
    base = sand_ground(textures.sand, tiles_x, tiles_y)
    weights = stage_weights(stage_grid)
    ground = base * weights[None][..., None]
    for stage in palette.STAGES:
        layer, _ = uniform_layer(textures, stage, base)
        ground = ground + layer * weights[stage][..., None]
    lip = (field_lip(weights) * LIP_SHARE)[..., None]
    lip_colour = np.array(palette.hex_to_srgb(palette.LEEWARD_LIP)) * 255.0
    return ground * (1.0 - lip) + lip_colour * lip * LIP_DARKENING
