"""Curated review renders for the chasm (art bible 1b.4): piece sheet, crack and valley at the RTS camera, junction cases, tiling proof.

nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/chasm_render.py -- <texture dir> <glb> <render dir> [samples]"

Writes chasm_sheet.png (the 17 nodes read back from the GLB), chasm_crack_rts.png and chasm_valley_rts.png (whole map, 30 degrees),
chasm_crack_azimuths.png, chasm_valley_azimuths.png and chasm_junction_azimuths.png and chasm_mirror_azimuths.png (2 by 2 at azimuths 0, 90, 180 and 270),
and chasm_tiling.png (floor, wall and depth mask, 2 by 2 repeats at native pixels).
"""

import math
import os
import sys
import tempfile
from typing import NamedTuple

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import chasm_assemble
import chasm_glb
import chasm_maps
import chasm_scene as scene_kit
import pngio

AZIMUTHS = (0, 90, 180, 270)
PANEL = (960, 540)
OVERVIEW = (1280, 720)
SHEET = (1600, 900)
SHEET_COLUMNS = 6
SHEET_SPACING = 2
VIEWS = {
    "crack": {"centre": (16.0, 9.5), "distance": 11.0, "overview": 27.0},
    "valley": {"centre": (10.0, 9.5), "distance": 12.0, "overview": 34.0},
    "junction": {"centre": (8.0, 6.5), "distance": 9.0, "overview": None},
    "mirror": {"centre": (7.0, 5.5), "distance": 10.0, "overview": None},
}


def render_to(scene, path):
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def read_render(path):
    image = bpy.data.images.load(path)
    values = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(values)
    height, width = image.size[1], image.size[0]
    bpy.data.images.remove(image)
    frame = values.reshape(height, width, 4)[::-1, :, :3]
    return np.floor(np.clip(frame, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8)


class Shot(NamedTuple):
    size: tuple
    samples: int
    azimuth: int
    distance: float
    centre: tuple


def map_scene(name, nodes, texdir, shot):
    scene = scene_kit.configure_scene(*shot.size, shot.samples)
    tile_map = chasm_assemble.TileMap(chasm_maps.MAPS[name]())
    scene_kit.ground_quads(tile_map, texdir)
    scene_kit.chasm_object(chasm_assemble.assemble(tile_map, nodes)[0], texdir)
    scene_kit.add_sun(scene)
    scene_kit.add_camera(scene, shot.centre, shot.distance, shot.azimuth)
    return scene


def map_frames(name, nodes, texdir, work, samples):
    view = VIEWS[name]
    frames = []
    for azimuth in AZIMUTHS:
        scene = map_scene(name, nodes, texdir, Shot(PANEL, samples, azimuth, view["distance"], view["centre"]))
        path = os.path.join(work, f"{name}_{azimuth}.png")
        render_to(scene, path)
        frames.append(read_render(path))
    return frames


def grid_of(frames):
    return np.concatenate([np.concatenate(frames[:2], axis=1), np.concatenate(frames[2:], axis=1)], axis=0)


def write_map_renders(name, nodes, texdir, outdir, work, samples):
    view = VIEWS[name]
    pngio.write_png(os.path.join(outdir, f"chasm_{name}_azimuths.png"), grid_of(map_frames(name, nodes, texdir, work, samples)))
    if view["overview"]:
        scene = map_scene(name, nodes, texdir, Shot(OVERVIEW, samples, 0, view["overview"], view["centre"]))
        render_to(scene, os.path.join(work, f"{name}_overview.png"))
        pngio.write_png(os.path.join(outdir, f"chasm_{name}_rts.png"), read_render(os.path.join(work, f"{name}_overview.png")))


def sheet_layout(names):
    """Tile centres on the integer grid, one empty tile between pieces."""
    return {
        name: (index % SHEET_COLUMNS * SHEET_SPACING + 0.5, -(index // SHEET_COLUMNS) * SHEET_SPACING + 0.5)
        for index, name in enumerate(names)
    }


def shifted(triangles, dx, dy):
    return [tuple((v[0] + dx, v[1] + dy, *v[2:]) for v in triangle) for triangle in triangles]


def add_label(text, x, y, material):
    curve = bpy.data.curves.new(text, "FONT")
    curve.body = text
    curve.size = 0.13
    curve.align_x = "CENTER"
    label = bpy.data.objects.new(text, curve)
    label.location = (x, y, 0.01)
    label.data.materials.append(material)
    bpy.context.scene.collection.objects.link(label)


def label_material():
    material = bpy.data.materials.new("label")
    material.use_nodes = True
    shader = next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (0.9, 0.88, 0.8, 1.0)
    shader.inputs["Roughness"].default_value = 1.0
    return material


def backdrop(texdir, layout):
    """Rock on every tile around the sheet pieces so the sand tiles stand out; nothing below the pieces, so no shadowed plane shows through."""
    taken = {(math.floor(x), math.floor(y)) for x, y in layout.values()}
    tile_map = chasm_assemble.TileMap(["r"])
    tile_map.cells = {(x, y): "r" for x in range(-4, 14) for y in range(-8, 4) if (x, y) not in taken}
    scene_kit.ground_quads(tile_map, texdir)


def render_sheet(texdir, glb, outdir, work, samples):
    document, meshes = chasm_glb.read_glb(glb)
    scene = scene_kit.configure_scene(*SHEET, samples)
    layout = sheet_layout([node["name"] for node in document["nodes"]])
    tagged, material = [], label_material()
    for name, (x, y) in layout.items():
        tagged += [(face, ".") for face in shifted(chasm_glb.mesh_to_triangles(meshes[name]), x, y)]
        add_label(name, x, y - 0.75, material)
    scene_kit.chasm_object(tagged, texdir)
    backdrop(texdir, layout)
    scene_kit.add_sun(scene)
    scene_kit.add_camera(scene, (5.5, -1.6), 9.5, 0, 52.0)
    path = os.path.join(work, "sheet.png")
    render_to(scene, path)
    pngio.write_png(os.path.join(outdir, "chasm_sheet.png"), read_render(path))


def repeated(pixels):
    return np.tile(pixels, (2, 2, 1))[..., :3]


def write_tiling_proof(texdir, outdir):
    images = {name: pngio.read_png(os.path.join(texdir, f"{name}.png")) for name in ("chasm-floor", "chasm-wall", "chasm-depth")}
    depth = np.repeat(np.repeat(repeated(images["chasm-depth"]), 2, axis=0), 2, axis=1)
    proof = np.concatenate([repeated(images["chasm-floor"]), repeated(images["chasm-wall"]), depth], axis=1)
    pngio.write_png(os.path.join(outdir, "chasm_tiling.png"), proof)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    texdir, glb, outdir = (os.path.abspath(path) for path in args[:3])
    samples = int(args[3]) if len(args) > 3 else 24
    os.makedirs(outdir, exist_ok=True)
    write_tiling_proof(texdir, outdir)
    nodes = chasm_assemble.glb_nodes(glb)
    with tempfile.TemporaryDirectory(prefix="chasm-render-") as work:
        render_sheet(texdir, glb, outdir, work, samples)
        for name in chasm_maps.MAPS:
            write_map_renders(name, nodes, texdir, outdir, work, samples)
    print("RENDERED", outdir)


if __name__ == "__main__":
    main()
