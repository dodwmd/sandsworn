"""Bake a structure's high poly onto its low-poly atlas: tangent normal, AO, painted base colour, roughness, metallic.

Called from <id>_bake.py as `structure_bake.main(prefix, geo, paint, entry_path, maps)`; writes <maps>/wear<N>_{base,normal,orm}.png
(512 px). Command line: `-- <wear: 100|60|25|0> [samples]`. The low poly is built in a fixed order and takes its UVs from the
committed wear<N>_uv.npy, applied only when its stored vertex positions match the built mesh. Cycles uses a fixed seed.
"""

import os
import sys

import bpy
import numpy as np

from harvester_geo import tri_count

TEX = 512
CAGE_EXTRUSION, MAX_RAY_DISTANCE = 0.035, 0.08


def scene_setup(samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    cyc = scene.cycles
    cyc.device = "CPU"
    cyc.seed = 7
    cyc.use_denoising = False
    cyc.samples = samples
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 6
    world = bpy.data.worlds.new("bake_world")
    world.use_nodes = True
    scene.world = world
    world.light_settings.distance = 0.12
    scene.view_settings.view_transform = "Standard"


def hp_objects(prefix, geo, wear, material):
    parts, _ = geo.build(True, wear)
    coll = bpy.data.collections.new(f"{prefix}_hp")
    bpy.context.scene.collection.children.link(coll)
    objs, tris = [], 0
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


def clear_default_scene():
    """The factory startup cube is a 2 tile occluder at the origin; it would darken the AO bake under the footing."""
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)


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
        type=kind, use_selected_to_active=True, cage_extrusion=CAGE_EXTRUSION, max_ray_distance=MAX_RAY_DISTANCE,
        margin=8, margin_type="EXTEND", target="IMAGE_TEXTURES", use_clear=True, **extra,
    )
    buf = np.empty(TEX * TEX * 4, np.float32)
    image.pixels.foreach_get(buf)
    return buf.reshape(TEX, TEX, 4)


def save(array, maps, wear, name, colour_space):
    img = bpy.data.images.new(name, TEX, TEX, alpha=False)
    img.colorspace_settings.name = colour_space
    out = np.array(array, np.float32)
    out[..., 3] = 1.0
    img.pixels.foreach_set(out.ravel())
    img.filepath_raw = os.path.join(maps, f"wear{wear}_{name}.png")
    img.file_format = "PNG"
    img.save()
    print("MAP", img.filepath_raw)


def bake_all(low, hps, material, samples):
    nodes = material.node_tree.nodes
    rough_node, metal_node = nodes["bake_rough"], nodes["bake_metal"]
    rough_node.outputs[0].default_value = metal_node.outputs[0].default_value = 0.0
    normal = bake(low, hps, "NORMAL", new_image("n", "Non-Color"), normal_space="TANGENT")
    scene = bpy.context.scene
    scene.cycles.samples = max(samples * 4, 128)
    ao = bake(low, hps, "AO", new_image("ao", "Non-Color"))
    scene.cycles.samples = samples
    colour = bake(low, hps, "EMIT", new_image("c", "sRGB"))
    rough_node.outputs[0].default_value = 1.0
    rough = bake(low, hps, "EMIT", new_image("r", "Non-Color"))
    rough_node.outputs[0].default_value = 0.0
    metal_node.outputs[0].default_value = 1.0
    metal = bake(low, hps, "EMIT", new_image("m", "Non-Color"))
    metal_node.outputs[0].default_value = 0.0
    return normal, ao, colour, rough, metal


def pack(normal, ao, colour, rough, metal):
    occ = np.clip(ao[..., 0], 0, 1)
    base = colour.copy()
    base[..., :3] *= (1.0 - 0.45 * (1.0 - occ))[..., None]
    orm = np.stack([occ, np.clip(rough[..., 0], 0, 1), np.clip(metal[..., 0], 0, 1), np.ones_like(occ)], axis=-1)
    return base, normal, orm


def main(prefix, geo, paint, entry_path, maps):
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    wear = int(args[0]) if args else 100
    samples = int(args[1]) if len(args) > 1 else 48
    entry = {"__file__": entry_path, "WEAR": wear, "BUILD": False}
    exec(open(entry_path).read(), entry)
    os.makedirs(maps, exist_ok=True)
    clear_default_scene()
    scene_setup(samples)
    material = paint.build_material(wear)
    hps = hp_objects(prefix, geo, wear, material)
    low, parts, _ = entry["joined_low"](wear)
    print(f"LOWPOLY triangles={sum(tri_count(p) for p in parts)}")
    base, normal, orm = pack(*bake_all(low, hps, material, samples))
    save(base, maps, wear, "base", "sRGB")
    save(normal, maps, wear, "normal", "Non-Color")
    save(orm, maps, wear, "orm", "Non-Color")
    print(f"BAKE_DONE wear={wear}")
