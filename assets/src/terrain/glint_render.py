"""Curated review renders for the glint textures.

nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/glint_render.py -- <texture dir> <render dir>"

Writes glint_sheet.png (albedo, normal, the four masks), tiling_glint.png (2x2 repeats at native pixels, all four junctions),
glint_stages.png (the four stages side by side on sand, 128 px per tile).
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import palette
import pngio
import render
from glint_shader import TILE_PX
from glint_world import GlintSet, sand_ground, uniform_layer
from periodic import box_down

STAGE_PANEL_TILES = 6


def read_texture(texdir, name):
    return pngio.read_png(os.path.join(texdir, f"{name}.png"))


def load_textures(texdir):
    masks = {stage: read_texture(texdir, f"glint-mask-{stage}") for stage in palette.STAGES}
    albedo = read_texture(texdir, "glint")
    return GlintSet(albedo, masks, read_texture(texdir, "sand-open")), albedo, read_texture(texdir, "glint-normal")


def to_uint8(ground):
    return np.floor(np.clip(ground, 0.0, 255.0) + 0.5).astype(np.uint8)


def write_sheet(albedo, normal, masks, outdir):
    half = albedo.shape[0] // 2
    top = np.concatenate([masks[stage][..., :3] for stage in palette.STAGES[:2]], axis=1)
    bottom = np.concatenate([masks[stage][..., :3] for stage in palette.STAGES[2:]], axis=1)
    mask_block = np.concatenate([top, bottom], axis=0)
    row = np.concatenate([box_down(albedo.astype(np.float32), 2).round().astype(np.uint8), np.repeat(np.repeat(normal, 4, axis=0), 4, axis=1), mask_block], axis=1)
    pngio.write_png(os.path.join(outdir, "glint_sheet.png"), row[:half])


def write_tiling(albedo, outdir):
    pngio.write_png(os.path.join(outdir, "tiling_glint.png"), render.junction_view(albedo))


def stage_panel(textures, stage):
    base = sand_ground(textures.sand, STAGE_PANEL_TILES, STAGE_PANEL_TILES)
    return to_uint8(uniform_layer(textures, stage, base)[0])


def write_stages(textures, outdir):
    panels = [stage_panel(textures, stage) for stage in palette.STAGES]
    gap = np.full((panels[0].shape[0], 8, 3), 40, dtype=np.uint8)
    strip = np.concatenate([part for panel in panels for part in (panel, gap)][:-1], axis=1)
    pngio.write_png(os.path.join(outdir, "glint_stages.png"), strip)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    texdir, outdir = os.path.abspath(args[0]), os.path.abspath(args[1])
    os.makedirs(outdir, exist_ok=True)
    textures, albedo, normal = load_textures(texdir)
    write_sheet(albedo, normal, textures.masks, outdir)
    write_tiling(albedo, outdir)
    write_stages(textures, outdir)
    print("RENDERED", outdir)


if __name__ == "__main__":
    main()
