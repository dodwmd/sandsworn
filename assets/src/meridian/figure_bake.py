"""Bake an infantry high poly onto the low poly atlas: tangent normal, AO, curvature/edge-aware painted
base colour, roughness and metallic. Writes <model>_maps/wear<N>_{base,normal,orm}.png (128 px).

blender -b --factory-startup --python-exit-code 1 --python figure_bake.py -- <model key> <wear: 100|60|25|0> [samples]
Model keys: infantry, meridian-rampart-guard or tessarine/<name> (figure_data.model_for).
The low poly is built in a fixed order and its UVs come from the committed wear<N>_uv.npy, which is applied only when
its stored vertex positions match the built mesh. Cycles uses a fixed seed; pixel values can still differ between
machines. Run once per wear state.
"""

import importlib
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
MODEL = args[0]
WEAR = int(args[1]) if len(args) > 1 else 100
SAMPLES = int(args[2]) if len(args) > 2 else 64
TEX = 128

from figure_data import SOURCE_ROOT, model_for
from harvester_geo import tri_count

SPEC = model_for(MODEL)
paint = importlib.import_module(SPEC["paint"])
LOOK = getattr(paint, "LOOK", None) or paint.MERIDIAN
ns = {"__file__": os.path.join(SOURCE_ROOT, SPEC["entry"]), "WEAR": WEAR, "BUILD": False}
exec(open(ns["__file__"]).read(), ns)
geo = ns["geo"]
MAPS = ns["MAPS"]


def scene_setup():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    cyc = scene.cycles
    cyc.device = "CPU"
    cyc.seed = 7
    cyc.use_denoising = False
    cyc.samples = SAMPLES
    world = bpy.data.worlds.new("bake_world")
    world.use_nodes = True
    scene.world = world
    world.light_settings.distance = 0.06
    scene.view_settings.view_transform = "Standard"


def hp_objects(material):
    parts, _ = geo.build(True, WEAR)
    coll = bpy.data.collections.new("figure_hp")
    bpy.context.scene.collection.children.link(coll)
    objs = []
    tris = 0
    for part in parts:
        mesh = bpy.data.meshes.new(f"hp_{part.name}")
        part.bm.to_mesh(mesh)
        tris += tri_count(part)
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
        type=kind, use_selected_to_active=True, cage_extrusion=0.012, max_ray_distance=0.03,
        margin=3, margin_type="EXTEND", target="IMAGE_TEXTURES", use_clear=True, **extra,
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


def hidden_faces(low, normal, parts):
    """Low-poly triangles of at least 0.0006 tile^2 whose centroid texel has a tangent-normal blue below 0.3."""
    uv = low.data.uv_layers.active.data
    count = 0
    for poly in low.data.polygons:
        if poly.area < 0.0006:
            continue
        u = sum(uv[i].uv.x for i in poly.loop_indices) / poly.loop_total
        v = sum(uv[i].uv.y for i in poly.loop_indices) / poly.loop_total
        if normal[min(TEX - 1, int(v * TEX)), min(TEX - 1, int(u * TEX)), 2] < 0.3:
            count += 1
            owner = parts[int(round(low.data.attributes["part"].data[poly.index].value))].name
            print(f"CONTACT_FACE {owner} area={poly.area:.4f} centre=({poly.center.x:.3f}, {poly.center.y:.3f}, {poly.center.z:.3f}) normal=({poly.normal.x:.2f}, {poly.normal.y:.2f}, {poly.normal.z:.2f})")
    return count


def main():
    os.makedirs(MAPS, exist_ok=True)
    scene_setup()
    material = paint.build_material(SPEC["id"], WEAR)
    hps = hp_objects(material)
    low, parts, _ = ns["joined_low"](WEAR)
    print(f"LOWPOLY triangles={sum(tri_count(p) for p in parts)}")
    nodes = material.node_tree.nodes
    rough_node, metal_node = nodes["bake_rough"], nodes["bake_metal"]
    rough_node.outputs[0].default_value = metal_node.outputs[0].default_value = 0.0

    normal = bake(low, hps, "NORMAL", new_image("n", "Non-Color"), normal_space="TANGENT")
    print(f"CONTACT_FACES wear={WEAR} polygons={hidden_faces(low, normal, parts)}")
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
    occ = np.clip(ao[..., 0], 0, 1)
    base = colour.copy()
    base[..., :3] *= (1.0 - LOOK.ao_strength * (1.0 - occ))[..., None]
    orm = np.stack([occ, np.clip(rough[..., 0], 0, 1), np.clip(metal[..., 0], 0, 1), np.ones_like(occ)], axis=-1)
    save(base, "base", "sRGB")
    save(normal, "normal", "Non-Color")
    save(orm, "orm", "Non-Color")
    print(f"BAKE_DONE wear={WEAR}")


main()
