"""Bake the boulder high poly onto the low poly atlas: tangent normal, AO, painted base colour and roughness.
Writes boulder_maps/wear<N>_{base,normal,orm}.png (512 px; metallic is 0).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python boulder_bake.py -- <wear: 100|60|0> [samples]
Wear 100 is intact, 60 cracked, 0 destruction. The low poly is built in a fixed order and its UVs come from the
committed wear<N>_uv.npy, which is applied only when its stored vertex positions match the built mesh. Cycles uses a
fixed seed; pixel values can still differ between machines.
"""

import os
import sys

import bmesh
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
WEAR = int(args[0])
SAMPLES = int(args[1]) if len(args) > 1 else 64
TEX = 512
CAGE_EXTRUSION, MAX_RAY, MARGIN = 0.035, 0.12, 16

import boulder_detail as detail
import boulder_paint as paint
import boulder_raster as raster
from harvester_geo import tri_count

ns = {"__file__": os.path.join(HERE, "boulder.py"), "WEAR": WEAR, "BUILD": False}
exec(open(ns["__file__"]).read(), ns)
geo, MAPS = ns["geo"], ns["MAPS"]


def scene_setup():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    cycles = scene.cycles
    cycles.device, cycles.seed, cycles.use_denoising = "CPU", 7, False
    cycles.samples = SAMPLES
    world = bpy.data.worlds.new("bake_world")
    world.use_nodes = True
    scene.world = world
    world.light_settings.distance = 0.08
    scene.view_settings.view_transform = "Standard"


def displace(mesh):
    """Relief along the vertex normals plus the crack and pit point attributes the shader reads."""
    count = len(mesh.vertices)
    co = np.empty(count * 3, np.float64)
    normals = np.empty(count * 3, np.float64)
    mesh.vertices.foreach_get("co", co)
    mesh.vertices.foreach_get("normal", normals)
    co, normals = co.reshape(-1, 3), normals.reshape(-1, 3)
    shift, crack, pit, facet = detail.relief(co, WEAR)
    mesh.vertices.foreach_set("co", (co + normals * shift[:, None]).ravel())
    for name, values in (("crack", crack), ("pit", pit), ("facet", facet)):
        mesh.attributes.new(name, "FLOAT", "POINT").data.foreach_set("value", values.astype(np.float32))
    mesh.update()


def hp_objects(material):
    parts, _ = geo.build(True, WEAR)
    collection = bpy.data.collections.new("boulder_hp")
    bpy.context.scene.collection.children.link(collection)
    objs = {}
    for part in parts:
        mesh = bpy.data.meshes.new(f"hp_{part.name}")
        part.bm.to_mesh(mesh)
        displace(mesh)
        mesh.materials.append(material)
        obj = bpy.data.objects.new(f"hp_{part.name}", mesh)
        collection.objects.link(obj)
        objs[part.name] = obj
    print(f"HIGHPOLY parts={len(objs)} triangles={sum(tri_count(p) for p in parts)}")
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
        type=kind, use_selected_to_active=True, cage_extrusion=CAGE_EXTRUSION, max_ray_distance=MAX_RAY,
        margin=0, target="IMAGE_TEXTURES", use_clear=True, **extra,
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
    """Low-poly polygons of at least 0.0006 tile^2 whose centroid texel has a tangent-normal blue below 0.3."""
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
            print(f"CONTACT_FACE {owner} area={poly.area:.4f} centre=({poly.center.x:.3f}, {poly.center.y:.3f}, {poly.center.z:.3f})")
    return count


MASS = ("body", "pedestal", "cap")


def groups(parts):
    """Part names baked together. Parts that meet another part at a crease or across a gap (the shoulder, the foot stones,
    the fracture pieces of the cracked boulder, every chunk of the destruction state) are baked alone, so their rays never hit the neighbour's surface."""
    names = [part.name for part in parts]
    if WEAR == geo.DESTRUCTION:
        return [[n] for n in names]
    return [[n for n in names if n in MASS]] + [[n] for n in names if n not in MASS]


def low_group(low, parts, members):
    """A copy of the low poly that keeps only the faces of `members` (UVs untouched)."""
    bm = bmesh.new()
    bm.from_mesh(low.data)
    layer = bm.faces.layers.float["part"]
    keep = {index for index, part in enumerate(parts) if part.name in members}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if int(round(f[layer])) not in keep], context="FACES")
    mesh = bpy.data.meshes.new("boulder_low_group")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("boulder_low_group", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def bake_maps(low, hps, material):
    """Normal, AO, colour and roughness of one group, each a (TEX, TEX, 4) array."""
    rough_node = material.node_tree.nodes["bake_rough"]
    rough_node.outputs[0].default_value = 0.0
    scene = bpy.context.scene
    scene.cycles.samples = SAMPLES
    maps = {"normal": bake(low, hps, "NORMAL", new_image("n", "Non-Color"), normal_space="TANGENT")}
    scene.cycles.samples = max(SAMPLES * 2, 128)
    maps["ao"] = bake(low, hps, "AO", new_image("ao", "Non-Color"))
    scene.cycles.samples = SAMPLES
    maps["colour"] = bake(low, hps, "EMIT", new_image("c", "sRGB"))
    rough_node.outputs[0].default_value = 1.0
    maps["rough"] = bake(low, hps, "EMIT", new_image("r", "Non-Color"))
    return maps


def composite(low, parts, hp_by_name, material):
    """Bake every group alone and merge the results by the texels each group's faces cover."""
    merged, covered = {}, np.zeros((TEX, TEX), bool)
    bpy.context.scene.collection.objects.unlink(low)
    for members in groups(parts):
        low_g = low_group(low, parts, members)
        maps = bake_maps(low_g, [hp_by_name[name] for name in members], material)
        mask = raster.baked_texels(maps["colour"])
        print(f"GROUP {members} faces={len(low_g.data.polygons)} baked_texels={int(mask.sum())}")
        for key, image in maps.items():
            merged.setdefault(key, np.zeros_like(image))[mask] = image[mask]
        covered |= mask
        bpy.data.objects.remove(low_g, do_unlink=True)
    return {key: raster.extend_margin(image, covered, MARGIN) for key, image in merged.items()}


def main():
    os.makedirs(MAPS, exist_ok=True)
    scene_setup()
    material = paint.build_material()
    hp_by_name = hp_objects(material)
    low, parts, _ = ns["joined_low"](WEAR)
    print(f"LOWPOLY triangles={sum(tri_count(p) for p in parts)}")
    maps = composite(low, parts, hp_by_name, material)
    print(f"CONTACT_FACES wear={WEAR} polygons={hidden_faces(low, maps['normal'], parts)}")
    occlusion = np.clip(maps["ao"][..., 0], 0, 1)
    base = maps["colour"].copy()
    base[..., :3] *= (1.0 - 0.45 * (1.0 - occlusion))[..., None]
    rough = np.clip(maps["rough"][..., 0], 0, 1)
    orm = np.stack([occlusion, rough, np.zeros_like(occlusion), np.ones_like(occlusion)], axis=-1)
    save(base, "base", "sRGB")
    save(maps["normal"], "normal", "Non-Color")
    save(orm, "orm", "Non-Color")
    print(f"BAKE_DONE wear={WEAR}")


main()
