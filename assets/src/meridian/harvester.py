"""Meridian Glint Harvester: low-poly game model (entry for assets/tools/export_glb.py and run.sh).

Builds the game mesh from harvester_geo.py, unwraps one atlas, splits it into named parts with their
pivots, and wires one material from the baked maps in harvester_maps/ (base colour, tangent normal,
ORM). Vertex colour: R = TEAM mask, G = wear, B = 0. Heavy-vehicle class, +Y forward, base at z 0.

Parameters (globals before exec, or environment):
  WEAR  SANDSWORN_WEAR  100 / 60 / 25 / 0 (0 = wreck)
  SEAT  SANDSWORN_SEAT  player | enemy  preview tint of the TEAM zone (never in the exported material)
Run standalone with `blender -b --python harvester.py`, or via assets/tools/run.sh.
"""

import math
import os
import sys

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/meridian/harvester.py")))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import harvester_geo as geo

WEAR = int(globals().get("WEAR", os.environ.get("SANDSWORN_WEAR", "100")))
SEAT = str(globals().get("SEAT", os.environ.get("SANDSWORN_SEAT", "player")))
PREFIX = "harvester"
MAPS = os.path.join(HERE, "harvester_maps")
TEX = 512


def purge(prefix=PREFIX):
    for obj in list(bpy.data.objects):
        if obj.name.startswith(prefix) or obj.name.startswith("smoke_") or obj.name.startswith("anchor_"):
            bpy.data.objects.remove(obj, do_unlink=True)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for item in list(block):
            if item.name.startswith(prefix) and item.users == 0:
                block.remove(item)


def merged_mesh(parts, name):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    for part in parts:
        tmp = bpy.data.meshes.new("tmp")
        part.bm.to_mesh(tmp)
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return mesh


def paint_vertex_colour(mesh, wear):
    """Corner colours: R = TEAM (face mask, hard edge), G = wear 0..1, B = 0."""
    team = mesh.attributes["team"].data
    attr = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    data = []
    for poly in mesh.polygons:
        r = 1.0 if team[poly.index].value > 0.5 else 0.0
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            noise = geo.hsh(round(co.x, 2), round(co.y, 2), round(co.z, 2))
            base = (1.0 - wear / 100.0) * 0.55 + 0.30 + 0.25 * noise - 0.12 * co.z
            g = max(0.0, min(1.0, base - (0.10 if r else 0.0)))
            data.append((r, g, 0.0, 1.0))
    flat = [c for rgba in data for c in rgba]
    attr.data.foreach_set("color", flat)
    mesh.color_attributes.active_color = attr
    mesh.color_attributes.render_color_index = list(mesh.color_attributes).index(attr)


def unwrap(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if not obj.data.uv_layers:
        obj.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(80), island_margin=0.003, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=0.003, rotate=False)
    bpy.ops.object.mode_set(mode="OBJECT")


def uv_path(wear):
    return os.path.join(MAPS, f"wear{wear}_uv.npy")


def save_uv(obj, wear):
    import numpy as np

    data = obj.data.uv_layers.active.data
    buf = np.empty(len(data) * 2, np.float32)
    data.foreach_get("uv", buf)
    os.makedirs(MAPS, exist_ok=True)
    np.save(uv_path(wear), buf)


def load_uv(obj, wear):
    import numpy as np

    path = uv_path(wear)
    if not os.path.exists(path):
        return False
    buf = np.load(path)
    layer = obj.data.uv_layers.new(name="UVMap") if not obj.data.uv_layers else obj.data.uv_layers.active
    if len(buf) != len(layer.data) * 2:
        return False
    layer.data.foreach_set("uv", buf)
    return True


def joined_low(wear=None):
    """The unwrapped single-object low poly with vertex colours, plus part list.

    Smart UV Project is not bit-stable between runs, so the committed wear<N>_uv.npy is loaded when its loop count
    matches; only a missing or mismatched file is unwrapped again and saved.
    """
    wear = WEAR if wear is None else wear
    parts, anchors = geo.build(False, wear)
    mesh = merged_mesh(parts, f"{PREFIX}_lowbake")
    paint_vertex_colour(mesh, wear)
    obj = bpy.data.objects.new(f"{PREFIX}_lowbake", mesh)
    bpy.context.scene.collection.objects.link(obj)
    if not load_uv(obj, wear):
        unwrap(obj)
        save_uv(obj, wear)
    return obj, parts, anchors


def remap_gauge(joined):
    """Gauge bars sample the ore heap texels of their own load stage, so the rear plate window bakes clean."""
    bm = bmesh.new()
    bm.from_mesh(joined.data)
    uv = bm.loops.layers.uv.active
    region = bm.faces.layers.float["region"]
    part = bm.faces.layers.float["part"]
    piles = {}
    for f in bm.faces:
        if int(round(f[region])) == geo.ORE:
            piles.setdefault(int(round(f[part])), []).append(f)
    for f in bm.faces:
        if int(round(f[region])) == geo.GAUGE:
            faces = piles.get(int(round(f[part])))
            if not faces:
                continue
            src = max(faces, key=lambda p: p.calc_area())
            total = [0.0, 0.0]
            for loop in src.loops:
                total[0] += loop[uv].uv.x
                total[1] += loop[uv].uv.y
            for loop in f.loops:
                loop[uv].uv = (total[0] / len(src.loops), total[1] / len(src.loops))
    bm.to_mesh(joined.data)
    bm.free()


def split_parts(joined, parts, collection):
    mesh = joined.data
    out = []
    for index, part in enumerate(parts):
        bm = bmesh.new()
        bm.from_mesh(mesh)
        layer = bm.faces.layers.float["part"]
        drop = [f for f in bm.faces if int(round(f[layer])) != index]
        bmesh.ops.delete(bm, geom=drop, context="FACES")
        if not bm.faces:
            bm.free()
            continue
        pivot = part.pivot
        bmesh.ops.translate(bm, vec=-pivot, verts=bm.verts)
        sub = bpy.data.meshes.new(f"{PREFIX}_{part.name}")
        bm.to_mesh(sub)
        bm.free()
        for name in ("region", "team", "part"):
            if name in sub.attributes:
                sub.attributes.remove(sub.attributes[name])
        if sub.color_attributes:
            sub.color_attributes.active_color = sub.color_attributes["Color"]
            sub.color_attributes.render_color_index = 0
        obj = bpy.data.objects.new(f"{PREFIX}_{part.name}", sub)
        obj.location = pivot
        collection.objects.link(obj)
        out.append(obj)
    return out


def bake_command(wear):
    return f"blender -b --factory-startup --python assets/src/meridian/harvester_bake.py -- {wear}"


def image_from(path, name, colour):
    if not os.path.exists(path):
        sys.exit(f"missing baked map {path}\nbake first: {bake_command(WEAR)}")
    img = bpy.data.images.load(path, check_existing=False)
    img.name = name
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    img.pack()
    return img


def glb_material(maps_prefix):
    """One material in glTF-friendly form: base colour, tangent normal, ORM (R occlusion, G rough, B metal)."""
    mat = bpy.data.materials.new(f"{PREFIX}_meridian")
    mat.use_nodes = True
    mat.use_backface_culling = True
    tree = mat.node_tree
    tree.nodes.clear()
    new, link = tree.nodes.new, tree.links.new
    out, bsdf = new("ShaderNodeOutputMaterial"), new("ShaderNodeBsdfPrincipled")
    link(bsdf.outputs["BSDF"], out.inputs["Surface"])
    base = new("ShaderNodeTexImage")
    base.image = image_from(f"{MAPS}/{maps_prefix}_base.png", f"{PREFIX}_base", True)
    nrm = new("ShaderNodeTexImage")
    nrm.image = image_from(f"{MAPS}/{maps_prefix}_normal.png", f"{PREFIX}_normal", False)
    orm = new("ShaderNodeTexImage")
    orm.image = image_from(f"{MAPS}/{maps_prefix}_orm.png", f"{PREFIX}_orm", False)
    nmap = new("ShaderNodeNormalMap")
    sep = new("ShaderNodeSeparateColor")
    link(base.outputs["Color"], bsdf.inputs["Base Color"])
    link(nrm.outputs["Color"], nmap.inputs["Color"])
    link(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    link(orm.outputs["Color"], sep.inputs["Color"])
    link(sep.outputs["Green"], bsdf.inputs["Roughness"])
    link(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    group = bpy.data.node_groups.get("glTF Material Output") or bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    if not group.interface.items_tree:
        group.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    gnode = new("ShaderNodeGroup")
    gnode.node_tree = group
    link(sep.outputs["Red"], gnode.inputs["Occlusion"])
    return mat


def build(wear=None):
    wear = WEAR if wear is None else wear
    purge()
    scene = bpy.context.scene
    coll = bpy.data.collections.get("harvester_model") or bpy.data.collections.new("harvester_model")
    if coll.name not in scene.collection.children:
        scene.collection.children.link(coll)
    joined, parts, anchors = joined_low(wear)
    remap_gauge(joined)
    objs = split_parts(joined, parts, coll)
    bpy.data.objects.remove(joined, do_unlink=True)
    mat = glb_material(f"wear{wear}")
    for obj in objs:
        obj.data.materials.append(mat)
    for name, pos in anchors.items():
        empty = bpy.data.objects.new(name, None)
        empty.empty_display_type = "PLAIN_AXES"
        empty.empty_display_size = 0.04
        empty.location = pos
        coll.objects.link(empty)
    return objs


if globals().get("BUILD", True):
    build()
