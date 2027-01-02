"""Bake the terrain textures headless: Cycles CPU lights a flat plane whose material is the procedural graph.

nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/bake.py -- <outdir> [only=name,name] [samples]"

The plane spans the repeat plus a margin of real periodic content, so the pixel filter never sees an image edge;
the margin is cropped away. Sun: south-west, 50 degrees (art bible 6.3), neutral white, so the albedo hex stays the target.
"""

import math
import os
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import palette
import pngio
import rock
import sand
import slab
from tiling import Surface, new_graph

MARGIN_PX = 16
SUN_ELEVATION = math.radians(50)
SUN_AZIMUTH = math.radians(225)
GAIN_LIMITS = (0.8, 1.25)
GRADE_PASSES = 12
GRADE_STEP = 2.2
PIT_DISTANCE = 0.009
VALUE_FLOOR = 38.5 / 255.0
BUILDERS = {**sand.BUILDERS, **rock.BUILDERS, **slab.BUILDERS}
ORDER = list(palette.SIZES)


def reset_scene(size_px, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 6
    scene.render.dither_intensity = 0.0
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    total = size_px + 2 * MARGIN_PX
    scene.render.resolution_x = total
    scene.render.resolution_y = total
    scene.render.resolution_percentage = 100
    cycles = scene.cycles
    cycles.device = "CPU"
    cycles.use_denoising = False
    cycles.samples = samples
    cycles.seed = 0
    cycles.use_animated_seed = False
    cycles.pixel_filter_type = "BOX"
    cycles.filter_width = 1.0
    cycles.diffuse_bounces = 0
    cycles.max_bounces = 0
    scene.world = bpy.data.worlds.new("black")
    return scene, total


def add_plane(size_px):
    reach = MARGIN_PX / size_px
    corners = [(-reach, -reach, 0), (1 + reach, -reach, 0), (1 + reach, 1 + reach, 0), (-reach, 1 + reach, 0)]
    mesh = bpy.data.meshes.new("plane")
    mesh.from_pydata(corners, [], [(0, 1, 2, 3)])
    plane = bpy.data.objects.new("plane", mesh)
    bpy.context.scene.collection.objects.link(plane)
    return plane


def add_camera(scene, size_px, total):
    camera = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = total / size_px
    camera.location = (0.5, 0.5, 10.0)
    scene.collection.objects.link(camera)
    scene.camera = camera


def add_sun(scene):
    light = bpy.data.lights.new("sun", "SUN")
    light.angle = 0.0
    light.energy = math.pi / math.sin(SUN_ELEVATION)
    sun = bpy.data.objects.new("sun", light)
    toward = Vector(
        (
            math.cos(SUN_ELEVATION) * math.cos(SUN_AZIMUTH),
            math.cos(SUN_ELEVATION) * math.sin(SUN_AZIMUTH),
            math.sin(SUN_ELEVATION),
        )
    )
    sun.rotation_euler = (-toward).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun)


def bumped_normal(g, surface):
    bump = g.node("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 1.0
    bump.inputs["Distance"].default_value = surface.distance
    g.tree.links.new(surface.height, bump.inputs["Height"])
    return bump.outputs["Normal"]


def finish_material(g, material, shader_output):
    out = g.node("ShaderNodeOutputMaterial")
    g.tree.links.new(shader_output, out.inputs["Surface"])
    return material


def albedo_material(name):
    g, material = new_graph(palette.SIZES[name])
    surface = BUILDERS[name](g)
    color = g.palette_ramp(g.clamp01(surface.tone), palette.PALETTES[name], palette.hex_to_linear)
    diffuse = g.node("ShaderNodeBsdfDiffuse")
    g.tree.links.new(color, diffuse.inputs["Color"])
    g.tree.links.new(bumped_normal(g, surface), diffuse.inputs["Normal"])
    return finish_material(g, material, diffuse.outputs["BSDF"])


def normal_material():
    g, material = new_graph()
    surface = rock.pit_height(g)
    surface = Surface(None, surface, PIT_DISTANCE)
    packed = g.node("ShaderNodeVectorMath", operation="MULTIPLY_ADD")
    g.tree.links.new(bumped_normal(g, surface), packed.inputs[0])
    packed.inputs[1].default_value = (0.5, 0.5, 0.5)
    packed.inputs[2].default_value = (0.5, 0.5, 0.5)
    emission = g.node("ShaderNodeEmission")
    g.tree.links.new(packed.outputs["Vector"], emission.inputs["Color"])
    return finish_material(g, material, emission.outputs["Emission"])


def render_pixels(scene, workdir):
    path = os.path.join(workdir, "frame.exr")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(path)
    values = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(values)
    total = scene.render.resolution_x
    frame = values.reshape(total, total, 4)[::-1, :, :3].copy()
    bpy.data.images.remove(image)
    return frame[MARGIN_PX : total - MARGIN_PX, MARGIN_PX : total - MARGIN_PX]


def linear_to_srgb(linear):
    clipped = np.clip(linear, 0.0, 1.0)
    return np.where(clipped <= 0.0031308, clipped * 12.92, 1.055 * np.power(clipped, 1 / 2.4) - 0.055)


def lift_to_floor(encoded):
    """Raise every pixel whose brightest channel is under VALUE_FLOOR by adding grey, so no pixel is darker than 6.3 allows."""
    value = encoded.max(axis=-1, keepdims=True)
    return encoded + np.maximum(VALUE_FLOOR - value, 0.0)


def grade_to_base(linear, base_hex):
    """Scale linear channels so the mean of the encoded, floored 8-bit colour, clipping included, lands on the base hex."""
    target = np.array(palette.hex_to_srgb(base_hex))
    gain = np.ones(3)
    for _ in range(GRADE_PASSES):
        encoded = lift_to_floor(linear_to_srgb(linear * gain)).reshape(-1, 3).mean(axis=0)
        gain = gain * np.power(target / encoded, GRADE_STEP)
    if gain.min() < GAIN_LIMITS[0] or gain.max() > GAIN_LIMITS[1]:
        raise SystemExit(f"grade gain {gain} outside {GAIN_LIMITS}: retune the family")
    return linear * gain, gain


def bake_one(name, workdir, outdir, samples):
    size = palette.SIZES[name]
    scene, total = reset_scene(size, samples)
    plane = add_plane(size)
    plane.data.materials.append(normal_material() if name == "pit-normal" else albedo_material(name))
    add_camera(scene, size, total)
    add_sun(scene)
    frame = render_pixels(scene, workdir)
    if name == "pit-normal":
        encoded = np.clip(frame, 0.0, 1.0)
        note = ""
    else:
        graded, gain = grade_to_base(frame, palette.PALETTES[name][0])
        encoded = lift_to_floor(linear_to_srgb(graded))
        note = f" gain={np.round(gain, 3).tolist()}"
    pixels = np.floor(encoded * 255.0 + 0.5).astype(np.uint8)
    path = os.path.join(outdir, f"{name}.png")
    pngio.write_png(path, pixels)
    print(f"BAKED {name} {size}px {os.path.getsize(path)} bytes{note}", flush=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    outdir = os.path.abspath(args[0])
    only = next((a.split("=")[1].split(",") for a in args[1:] if a.startswith("only=")), ORDER)
    samples = next((int(a) for a in args[1:] if a.isdigit()), 8)
    os.makedirs(outdir, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="terrain-bake-") as workdir:
        for name in ORDER:
            if name in only:
                bake_one(name, workdir, outdir, samples)


if __name__ == "__main__":
    main()
