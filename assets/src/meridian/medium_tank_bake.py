"""Bake the medium tank high poly onto the low poly atlas: tangent normal, AO, curvature/edge-aware painted
base colour, roughness and metallic. Writes medium_tank_maps/wear<N>_{base,normal,orm}.png (512 px).

blender -b --factory-startup --python medium_tank_bake.py -- <wear: 100|60|25|0> [samples]
The low poly is built in canonical order and its UVs come from the committed wear<N>_uv.npy, which is applied only
when its stored vertex positions match the built mesh. Fixed Cycles seed. Run once per wear state.
"""

import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
WEAR = int(args[0]) if args else 100
SAMPLES = int(args[1]) if len(args) > 1 else 48
TEX = 512
MAPS = os.path.join(HERE, "medium_tank_maps")

import medium_tank_geo as geo
import medium_tank_paint as paint

ns = {"__file__": os.path.join(HERE, "medium_tank.py"), "WEAR": WEAR, "BUILD": False}
exec(open(ns["__file__"]).read(), ns)


def scene_setup():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    cyc = scene.cycles
    cyc.device = "CPU"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 6
    cyc.seed = 7
    cyc.use_denoising = False
    cyc.samples = SAMPLES
    world = bpy.data.worlds.new("bake_world")
    world.use_nodes = True
    scene.world = world
    world.light_settings.distance = 0.12
    scene.view_settings.view_transform = "Standard"


def hp_objects(material):
    parts, _ = geo.build(True, WEAR)
    coll = bpy.data.collections.new("medium_tank_hp")
    bpy.context.scene.collection.children.link(coll)
    objs = []
    tris = 0
    for part in parts:
        mesh = bpy.data.meshes.new(f"hp_{part.name}")
        part.bm.to_mesh(mesh)
        tris += geo.tri_count(part)
        obj = bpy.data.objects.new(f"hp_{part.name}", mesh)
        mesh.materials.append(material)
        coll.objects.link(obj)
        objs.append(obj)
    print(f"HIGHPOLY parts={len(objs)} triangles={tris}")
    return objs


def new_image(name, colour_space):
    img = bpy.data.images.new(name, TEX, TEX, alpha=False, float_buffer=True)
    img.colorspace_settings.name = colour_space
    return img


def target_material(low, image):
    mat = bpy.data.materials.new("bake_target")
    mat.use_nodes = True
    node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    mat.node_tree.nodes.active = node
    low.data.materials.clear()
    low.data.materials.append(mat)


def bake(low, hps, kind, image, **extra):
    target_material(low, image)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in hps:
        obj.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    bpy.ops.object.bake(
        type=kind, use_selected_to_active=True, cage_extrusion=0.035, max_ray_distance=0.08,
        margin=8, margin_type="EXTEND", target="IMAGE_TEXTURES", use_clear=True, **extra,
    )
    buf = np.empty(TEX * TEX * 4, np.float32)
    image.pixels.foreach_get(buf)
    return buf.reshape(TEX, TEX, 4)


def save(array, name, colour_space):
    img = bpy.data.images.new(name, TEX, TEX, alpha=False)
    img.colorspace_settings.name = colour_space
    out = np.array(array, np.float32)
    out[..., 3] = 1.0
    img.pixels.foreach_set(out.ravel())
    img.filepath_raw = os.path.join(MAPS, f"wear{WEAR}_{name}.png")
    img.file_format = "PNG"
    img.save()
    print("MAP", img.filepath_raw)


def main():
    os.makedirs(MAPS, exist_ok=True)
    scene_setup()
    material = paint.build_material(WEAR)
    hps = hp_objects(material)
    low, parts, _ = ns["joined_low"](WEAR)
    print(f"LOWPOLY triangles={sum(geo.tri_count(p) for p in parts)}")
    nodes = material.node_tree.nodes
    rough_node, metal_node = nodes["bake_rough"], nodes["bake_metal"]
    rough_node.outputs[0].default_value = metal_node.outputs[0].default_value = 0.0

    normal = bake(low, hps, "NORMAL", new_image("n", "Non-Color"), normal_space="TANGENT")
    scene = bpy.context.scene
    scene.cycles.samples = max(SAMPLES * 4, 128)
    ao = bake(low, hps, "AO", new_image("ao", "Non-Color"))
    scene.cycles.samples = SAMPLES
    colour = bake(low, hps, "EMIT", new_image("c", "sRGB"))
    rough_node.outputs[0].default_value = 1.0
    rough = bake(low, hps, "EMIT", new_image("r", "Non-Color"))
    rough_node.outputs[0].default_value = 0.0
    metal_node.outputs[0].default_value = 1.0
    metal = bake(low, hps, "EMIT", new_image("m", "Non-Color"))

    metal_node.outputs[0].default_value = 0.0
    nodes["bake_mask"].outputs[0].default_value = 1.0
    ore = np.clip(bake(low, hps, "EMIT", new_image("k", "Non-Color"))[..., 0], 0, 1)
    occ = np.clip(ao[..., 0], 0, 1)
    base = colour.copy()
    base[..., :3] *= (1.0 - 0.45 * (1.0 - 0.75 * ore) * (1.0 - occ))[..., None]
    orm = np.stack([occ, np.clip(rough[..., 0], 0, 1), np.clip(metal[..., 0], 0, 1), np.ones_like(occ)], axis=-1)
    save(base, "base", "sRGB")
    save(normal, "normal", "Non-Color")
    save(orm, "orm", "Non-Color")
    print(f"BAKE_DONE wear={WEAR}")


main()
