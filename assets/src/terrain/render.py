"""Curated review renders for the terrain textures.

nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/render.py -- <texture dir> <render dir> [samples]"

Writes sheet.png (every texture flat), tiling_sand.png, tiling_rock.png, tiling_slab.png, tiling_pit.png (native pixels, 2x2 repeats cropped from a 3x3 tiling so all four junctions show)
and rts_preview.png (game camera, 30 degrees above the horizon, quad grid, variant hashed per tile, rock and slab mixed).
"""

import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import palette
import pngio

GRID_W, GRID_H = 72, 60
CAMERA_DISTANCE = 22.0
CAMERA_FOV = 0.8
RESOLUTION = (1280, 720)
SUN_ELEVATION = math.radians(50)
SUN_AZIMUTH = math.radians(225)
SKY_FILL = "9FB4C9"
FILL_STRENGTH = 0.45
SHEET_TILE_PX = 256
TILES_PER_REPEAT = {"slab": 2}
PIT_REPEATS_PER_TILE = 2


def hash2(x, y, salt):
    value = (x * 73856093) ^ (y * 19349663) ^ (salt * 83492791)
    value = (value ^ (value >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((value ^ (value >> 16)) & 0xFFFF) / 65535.0


def block_hash(x, y, size, salt):
    return hash2(x // size, y // size, salt)


def pick_sand(x, y):
    if block_hash(x, y, 10, 7) < 0.07:
        return "sand-pan"
    if block_hash(x, y, 8, 5) < 0.25:
        return "sand-dune"
    return "sand-open"


def in_pad(x, y, pad):
    left, bottom, width, height = pad
    return left <= x < left + width and bottom <= y < bottom + height


PADS = ((38, 24, 8, 6), (22, 34, 6, 5))


def hard_ground(x, y):
    if any(in_pad(x, y, pad) for pad in PADS):
        return "slab"
    if any(in_pad(x, y, (p[0] - 1, p[1] - 1, p[2] + 2, p[3] + 2)) for p in PADS):
        return "rock-bedrock"
    if block_hash(x, y, 6, 1) < 0.22:
        return "rock-scree" if hash2(x, y, 2) < 0.35 else "rock-bedrock"
    return None


def classify(x, y):
    kind = hard_ground(x, y)
    if kind:
        return kind
    near = any(hard_ground(x + dx, y + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1))
    return "sand-packed" if near and hash2(x, y, 9) < 0.7 else pick_sand(x, y)


def downsample(pixels, factor):
    height, width, channels = pixels.shape
    blocks = pixels.reshape(height // factor, factor, width // factor, factor, channels)
    return blocks.mean(axis=(1, 3)).round().astype(np.uint8)


def fit_tile(pixels, target):
    if pixels.shape[0] > target:
        return downsample(pixels, pixels.shape[0] // target)
    return np.repeat(np.repeat(pixels, target // pixels.shape[0], axis=0), target // pixels.shape[0], axis=1)


def junction_view(pixels):
    """Native pixels from a 3x3 tiling, cropped to 2x2 repeats that hold all four junctions."""
    size = pixels.shape[0]
    grid = np.tile(pixels, (3, 3, 1))
    start = size // 2
    return grid[start : start + 2 * size, start : start + 2 * size]


def write_sheet(images, outdir):
    names = list(palette.SIZES)
    tiles = [fit_tile(images[name], SHEET_TILE_PX) for name in names]
    rows = [np.concatenate(tiles[i : i + 4], axis=1) for i in range(0, len(tiles), 4)]
    pngio.write_png(os.path.join(outdir, "sheet.png"), np.concatenate(rows, axis=0))


def write_proofs(images, outdir):
    groups = {
        "sand": ["sand-open", "sand-dune", "sand-packed", "sand-pan"],
        "rock": ["rock-bedrock", "rock-scree"],
        "slab": ["slab"],
        "pit": ["pit-normal"],
    }
    for family, names in groups.items():
        blocks = [junction_view(images[name]) for name in names]
        columns = 2 if len(blocks) > 1 else 1
        rows = [np.concatenate(blocks[i : i + columns], axis=1) for i in range(0, len(blocks), columns)]
        pngio.write_png(os.path.join(outdir, f"tiling_{family}.png"), np.concatenate(rows, axis=0))


def load_image(path, colorspace):
    image = bpy.data.images.load(path)
    image.colorspace_settings.name = colorspace
    return image


def textured_material(name, texdir):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Roughness"].default_value = 1.0
    albedo = nodes.new("ShaderNodeTexImage")
    albedo.image = load_image(os.path.join(texdir, f"{name}.png"), "sRGB")
    albedo.interpolation = "Linear"
    links.new(albedo.outputs["Color"], shader.inputs["Base Color"])
    if name.startswith("rock"):
        add_pit_normal(material, texdir, shader)
    return material


def add_pit_normal(material, texdir, shader):
    nodes, links = material.node_tree.nodes, material.node_tree.links
    coords = nodes.new("ShaderNodeTexCoord")
    scale = nodes.new("ShaderNodeMapping")
    scale.inputs["Scale"].default_value = (PIT_REPEATS_PER_TILE * 4,) * 3
    pit = nodes.new("ShaderNodeTexImage")
    pit.image = load_image(os.path.join(texdir, "pit-normal.png"), "Non-Color")
    normal = nodes.new("ShaderNodeNormalMap")
    normal.inputs["Strength"].default_value = 0.8
    links.new(coords.outputs["UV"], scale.inputs["Vector"])
    links.new(scale.outputs["Vector"], pit.inputs["Vector"])
    links.new(pit.outputs["Color"], normal.inputs["Color"])
    links.new(normal.outputs["Normal"], shader.inputs["Normal"])


def build_ground(texdir):
    names = list(palette.PALETTES)
    mesh = bpy.data.meshes.new("ground")
    verts = [(x, y, 0.0) for y in range(GRID_H + 1) for x in range(GRID_W + 1)]
    faces, kinds = [], []
    for y in range(GRID_H):
        for x in range(GRID_W):
            corner = y * (GRID_W + 1) + x
            faces.append((corner, corner + 1, corner + GRID_W + 2, corner + GRID_W + 1))
            kinds.append(classify(x, y))
    mesh.from_pydata(verts, [], faces)
    layer = mesh.uv_layers.new(name="UV")
    for polygon, kind in zip(mesh.polygons, kinds, strict=True):
        polygon.material_index = names.index(kind)
        repeat = TILES_PER_REPEAT.get(kind, 4)
        for loop_index in polygon.loop_indices:
            point = verts[mesh.loops[loop_index].vertex_index]
            layer.data[loop_index].uv = (point[0] / repeat, point[1] / repeat)
    for name in names:
        mesh.materials.append(textured_material(name, texdir))
    ground = bpy.data.objects.new("ground", mesh)
    bpy.context.scene.collection.objects.link(ground)


def add_lights(scene):
    light = bpy.data.lights.new("sun", "SUN")
    light.color = (1.0, 0.914, 0.769)
    light.energy = math.pi / math.sin(SUN_ELEVATION) * 0.9
    sun = bpy.data.objects.new("sun", light)
    toward = Vector((math.cos(SUN_ELEVATION) * math.cos(SUN_AZIMUTH), math.cos(SUN_ELEVATION) * math.sin(SUN_AZIMUTH), math.sin(SUN_ELEVATION)))
    sun.rotation_euler = (-toward).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    scene.world = sky_world()


def sky_world():
    world = bpy.data.worlds.new("sky")
    background = next(node for node in world.node_tree.nodes if node.type == "BACKGROUND")
    background.inputs["Color"].default_value = (*palette.hex_to_linear(SKY_FILL), 1.0)
    background.inputs["Strength"].default_value = FILL_STRENGTH
    return world


def add_rts_camera(scene):
    centre = Vector((GRID_W / 2, GRID_H / 2, 0.0))
    offset = Vector((0.0, -math.cos(math.radians(30)), math.sin(math.radians(30)))) * CAMERA_DISTANCE
    camera = bpy.data.objects.new("rts", bpy.data.cameras.new("rts"))
    camera.data.sensor_fit = "VERTICAL"
    camera.data.angle = CAMERA_FOV
    camera.location = centre + offset
    camera.rotation_euler = (-offset).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(camera)
    scene.camera = camera


def setup_rts_scene(samples, filepath):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 6
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.seed = 0
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = RESOLUTION
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "Standard"
    scene.render.filepath = filepath
    add_lights(scene)
    add_rts_camera(scene)


def render_rts(texdir, outdir, samples):
    setup_rts_scene(samples, os.path.join(outdir, "rts_preview.png"))
    build_ground(texdir)
    bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    texdir, outdir = os.path.abspath(args[0]), os.path.abspath(args[1])
    samples = int(args[2]) if len(args) > 2 else 24
    os.makedirs(outdir, exist_ok=True)
    images = {name: pngio.read_png(os.path.join(texdir, f"{name}.png")) for name in palette.SIZES}
    write_sheet(images, outdir)
    write_proofs(images, outdir)
    render_rts(texdir, outdir, samples)
    print("RENDERED", outdir)


if __name__ == "__main__":
    main()
