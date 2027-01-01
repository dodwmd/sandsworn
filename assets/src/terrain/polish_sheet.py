"""Before and after sheet of the ground textures: native crops, and a tile mosaic at the 40 and 27 px per tile zooms.

blender -b --factory-startup --python-exit-code 1 --python polish_sheet.py -- <before dir> <after dir> <out.png> [before rts.png after rts.png]
Each half of the sheet is one state: the top half is <before dir>, the bottom half is <after dir>. A half holds a strip of
256 px native crops (open, dune, packed, pan, bedrock, scree), a 24 by 6 tile mosaic at 40 px per tile, the same at
27 px per tile, and, when the two boulder renders are given, the corridor of that render. The mosaic lays the kinds out
as sand, dune, packed sand, pan, scree and bedrock blocks, the way the preview level does.
"""

import os
import sys

import bpy
import numpy as np

NAMES = ("sand-open", "sand-dune", "sand-packed", "sand-pan", "rock-scree", "rock-bedrock")
CROP = 256
ZOOMS = (40, 27)
MOSAIC_TILES = (24, 6)
TILES_PER_REPEAT = 4
BLOCKS = ((0, 6, "sand-open"), (6, 9, "sand-dune"), (9, 11, "sand-packed"), (11, 13, "sand-pan"), (13, 15, "rock-scree"), (15, 24, "rock-bedrock"))
STRIP_COLUMNS = 6
RENDER_CROP = (slice(200, 340), slice(330, 630))


def load(path):
    image = bpy.data.images.load(path)
    width, height = image.size
    values = np.empty(width * height * 4, np.float32)
    image.pixels.foreach_get(values)
    bpy.data.images.remove(image)
    return values.reshape(height, width, 4)[::-1, :, :3]


def resampled(texture, size):
    image = bpy.data.images.new("resample", texture.shape[1], texture.shape[0], alpha=False)
    image.pixels.foreach_set(np.dstack([texture[::-1], np.ones(texture.shape[:2])]).astype(np.float32).ravel())
    image.scale(size, size)
    values = np.empty(size * size * 4, np.float32)
    image.pixels.foreach_get(values)
    bpy.data.images.remove(image)
    return values.reshape(size, size, 4)[::-1, :, :3]


def mosaic(textures, pixels_per_tile):
    columns, rows = MOSAIC_TILES
    repeat = pixels_per_tile * TILES_PER_REPEAT
    canvas = np.zeros((rows * pixels_per_tile, columns * pixels_per_tile, 3), np.float32)
    for first, last, name in BLOCKS:
        tiled = np.tile(resampled(textures[name], repeat), (-(-canvas.shape[0] // repeat), -(-canvas.shape[1] // repeat), 1))
        canvas[:, first * pixels_per_tile : last * pixels_per_tile] = tiled[: canvas.shape[0], first * pixels_per_tile : last * pixels_per_tile]
    return canvas


def strip(textures):
    return np.concatenate([textures[name][:CROP, :CROP] for name in NAMES], axis=1)


def padded(row, width):
    blank = np.zeros((row.shape[0], width - row.shape[1], 3), np.float32)
    return np.concatenate([row, blank], axis=1)


def half(directory, render, width):
    textures = {name: load(os.path.join(directory, name + ".png")) for name in NAMES}
    rows = [strip(textures)] + [mosaic(textures, zoom) for zoom in ZOOMS]
    if render is not None:
        rows.append(load(render)[RENDER_CROP])
    return np.concatenate([padded(row, width) for row in rows], axis=0)


def save(array, path):
    image = bpy.data.images.new("sheet", array.shape[1], array.shape[0], alpha=False)
    rgba = np.dstack([array[::-1], np.ones(array.shape[:2])])
    image.pixels.foreach_set(rgba.astype(np.float32).ravel())
    image.filepath_raw, image.file_format = path, "PNG"
    image.save()


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    before, after, out = (os.path.abspath(a) for a in args[:3])
    renders = [os.path.abspath(a) for a in args[3:5]] or [None, None]
    width = CROP * STRIP_COLUMNS
    sheet = np.concatenate([half(before, renders[0], width), half(after, renders[1], width)], axis=0)
    save(sheet, out)
    print(f"SHEET {out} {sheet.shape[1]}x{sheet.shape[0]}")


main()
