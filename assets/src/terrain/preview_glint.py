"""The glint field of the preview level composed from the committed textures: one stage per tile column band, numpy at 128 px per tile.

The loader-side rules are glint_shader.py; this only walks the tiles of the field with it. Row 0 of the image is the north edge.
"""

import os

import numpy as np

import palette
import pngio
from glint_shader import TILE_PX, stage_ground, world_fields
from glint_world import GlintSet, quadrant, sand_ground
from preview_level import GLINT_FIELD, PATCH_ORIGIN, TEXTURE_DIR, WORLD_SIZE, glint_stage


def read_texture(name):
    return pngio.read_png(os.path.join(TEXTURE_DIR, f"{name}.png"))


def load_glint_set():
    masks = {stage: read_texture(f"glint-mask-{stage}") for stage in palette.STAGES}
    return GlintSet(read_texture("glint"), masks, read_texture("sand-open"))


def tile_box(column, row):
    return np.s_[row * TILE_PX : (row + 1) * TILE_PX, column * TILE_PX : (column + 1) * TILE_PX]


def compose_tile(textures, base, fields, column, row):
    stage = glint_stage(PATCH_ORIGIN[0] + GLINT_FIELD[0] + column)
    box = tile_box(column, row)
    relief = quadrant(textures.relief, column, row)
    ground, _ = stage_ground(base[box], relief, quadrant(textures.masks[stage], column, row), stage, {name: field[box] for name, field in fields.items()})
    return ground


def compose_field(textures):
    """RGB uint8 image of the whole field, 128 px per tile."""
    _, _, width, height = GLINT_FIELD
    base = sand_ground(textures.sand, width, height)
    north_row = WORLD_SIZE - 1 - (PATCH_ORIGIN[1] + GLINT_FIELD[1] + height - 1)
    fields = world_fields((PATCH_ORIGIN[0] + GLINT_FIELD[0], north_row), base.shape[:2])
    image = np.zeros(base.shape, dtype=np.float32)
    for row in range(height):
        for column in range(width):
            image[tile_box(column, row)] = compose_tile(textures, base, fields, column, row)
    return np.floor(np.clip(image, 0.0, 255.0) + 0.5).astype(np.uint8)
