"""Curated review renders for the glint textures.

nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/glint_render.py -- <texture dir> <render dir> [samples]"

Writes glint_sheet.png (albedo, normal, the four masks), tiling_glint.png (2x2 repeats at native pixels, all four junctions),
glint_stages.png (the four stages side by side on sand, 128 px per tile) and glint_rts_preview.png (game camera, a glint
field of mixed stages on sand with the leeward lip).
"""

import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import palette
import pngio
import render
from glint_shader import TILE_PX
from glint_world import GlintSet, field_ground
from periodic import box_down

WORLD_TILES = (72, 60)
PREVIEW_BOX = (20, 18, 32, 24)
PREVIEW_TILE_PX = 64
STAGE_PANEL_TILES = 6
FIELD_RADII = (13.0, 9.5)
EDGE_JITTER = 0.14
SPENT_SHARE = 0.1
STAGE_RINGS = ((0.45, "full"), (0.72, "medium"), (1.0, "thin"))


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


def stage_panel_grid(stage):
    size, margin = STAGE_PANEL_TILES, 1
    return [[stage if margin <= x < size - margin and margin <= y < size - margin else None for x in range(size)] for y in range(size)]


def write_stages(textures, outdir):
    panels = [to_uint8(field_ground(textures, stage_panel_grid(stage))) for stage in palette.STAGES]
    gap = np.full((panels[0].shape[0], 8, 3), 40, dtype=np.uint8)
    strip = np.concatenate([part for panel in panels for part in (panel, gap)][:-1], axis=1)
    pngio.write_png(os.path.join(outdir, "glint_stages.png"), strip)


def stage_for(x, y, centre):
    dx, dy = (x - centre[0]) / FIELD_RADII[0], (y - centre[1]) / FIELD_RADII[1]
    reach = np.hypot(dx, dy) + (render.hash2(x, y, 3) - 0.5) * 2.0 * EDGE_JITTER
    if reach > 1.0:
        return None
    if render.hash2(x, y, 4) < SPENT_SHARE and reach > 0.2:
        return "spent"
    return next(stage for limit, stage in STAGE_RINGS if reach <= limit)


def preview_grid():
    left, bottom, width, height = PREVIEW_BOX
    centre = (width / 2 - 0.5, height / 2 - 0.5)
    return [[stage_for(x, y, centre) for x in range(width)] for y in range(height)]


def world_ground(textures):
    tiles_x, tiles_y = WORLD_TILES
    half = box_down(textures.sand, TILE_PX // PREVIEW_TILE_PX)
    repeats = (tiles_y // 4 + 1, tiles_x // 4 + 1, 1)
    world = np.tile(half, repeats)[: tiles_y * PREVIEW_TILE_PX, : tiles_x * PREVIEW_TILE_PX]
    left, bottom, width, height = PREVIEW_BOX
    field = box_down(field_ground(textures, preview_grid()), TILE_PX // PREVIEW_TILE_PX)
    top_row = (tiles_y - bottom - height) * PREVIEW_TILE_PX
    world[top_row : top_row + field.shape[0], left * PREVIEW_TILE_PX : left * PREVIEW_TILE_PX + field.shape[1]] = field
    return world


def world_material(path):
    material = bpy.data.materials.new("glint-world")
    material.use_nodes = True
    shader = next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    shader.inputs["Roughness"].default_value = 1.0
    image = material.node_tree.nodes.new("ShaderNodeTexImage")
    image.image = render.load_image(path, "sRGB")
    image.interpolation = "Linear"
    material.node_tree.links.new(image.outputs["Color"], shader.inputs["Base Color"])
    return material


def render_preview(textures, outdir, samples):
    ground_path = os.path.join(outdir, "world_ground_scratch.png")
    pngio.write_png(ground_path, to_uint8(world_ground(textures)))
    render.setup_rts_scene(samples, os.path.join(outdir, "glint_rts_preview.png"))
    width, height = WORLD_TILES
    mesh = bpy.data.meshes.new("world")
    mesh.from_pydata([(0, 0, 0), (width, 0, 0), (width, height, 0), (0, height, 0)], [], [(0, 1, 2, 3)])
    layer = mesh.uv_layers.new(name="UV")
    for loop, uv in zip(mesh.loops, ((0, 0), (1, 0), (1, 1), (0, 1)), strict=True):
        layer.data[loop.index].uv = uv
    mesh.materials.append(world_material(ground_path))
    bpy.context.scene.collection.objects.link(bpy.data.objects.new("world", mesh))
    bpy.ops.render.render(write_still=True)
    os.remove(ground_path)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    texdir, outdir = os.path.abspath(args[0]), os.path.abspath(args[1])
    samples = int(args[2]) if len(args) > 2 else 24
    os.makedirs(outdir, exist_ok=True)
    textures, albedo, normal = load_textures(texdir)
    write_sheet(albedo, normal, textures.masks, outdir)
    write_tiling(albedo, outdir)
    write_stages(textures, outdir)
    render_preview(textures, outdir, samples)
    print("RENDERED", outdir)


if __name__ == "__main__":
    main()
