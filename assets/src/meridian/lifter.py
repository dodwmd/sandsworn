"""Meridian Lifter: low-poly game model (entry for assets/tools/export_glb.py and run.sh).

Builds the game mesh from lifter_geo.py, unwraps one atlas, splits it into named parts with their
pivots, and wires one material from the baked maps in lifter_maps/ (base colour, tangent normal,
ORM). Vertex colour: R = TEAM mask, G = wear, B = 0. Flier class, +Y forward, leg pad soles at z 0.

Parameters (globals before exec, or environment):
  WEAR  SANDSWORN_WEAR  100 / 60 / 25 / 0 (0 = wreck)
  SEAT  SANDSWORN_SEAT  player | enemy  preview tint of the TEAM zone (never in the exported material)
Run standalone with `blender -b --python lifter.py`, or via assets/tools/run.sh.
"""

import os
import sys

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/meridian/lifter.py")))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import lifter_geo as geo
import harvester_uv as uvstore
import lifter_wear as wearing

WEAR = int(globals().get("WEAR", os.environ.get("SANDSWORN_WEAR", "100")))
SEAT = str(globals().get("SEAT", os.environ.get("SANDSWORN_SEAT", "player")))
PREFIX = "lifter"
MAPS = os.path.join(HERE, "lifter_maps")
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


def corner_wear_terms(mesh):
    """(is_team, raw) per corner: hashed noise minus a height slope, before centring."""
    team = mesh.attributes["team"].data
    terms = []
    for poly in mesh.polygons:
        is_team = team[poly.index].value > 0.5
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            noise = geo.hsh(round(co.x, 2), round(co.y, 2), round(co.z, 2))
            terms.append((is_team, wearing.NOISE_SPAN * noise - wearing.HEIGHT_SLOPE * co.z))
    return terms


def group_means(terms):
    means = {}
    for flag in (False, True):
        raws = [raw for is_team, raw in terms if is_team == flag]
        means[flag] = sum(raws) / len(raws) if raws else 0.0
    return means


def paint_vertex_colour(mesh, wear):
    """Corner colours: R = TEAM (face mask, hard edge), G = wear 0..1, B = 0.

    G is the state's target mean plus the centred noise; TEAM corners sit `TEAM_DROP` below the target."""
    terms = corner_wear_terms(mesh)
    means = group_means(terms)
    target = wearing.TARGET_MEAN[wear]
    flat = []
    for is_team, raw in terms:
        g = target + raw - means[is_team] - (wearing.TEAM_DROP if is_team else 0.0)
        flat += [1.0 if is_team else 0.0, max(0.0, min(1.0, g)), 0.0, 1.0]
    attr = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    attr.data.foreach_set("color", flat)
    mesh.color_attributes.active_color = attr
    mesh.color_attributes.render_color_index = list(mesh.color_attributes).index(attr)


def joined_low(wear=None):
    """The unwrapped single-object low poly with vertex colours, plus part list.

    The mesh is built in a fixed order, so the committed wear<N>_uv.npy applies to it loop for loop. A file whose
    stored vertex positions differ from the built mesh is rejected and the mesh is unwrapped again.
    """
    wear = WEAR if wear is None else wear
    parts, anchors = geo.build(False, wear)
    mesh = merged_mesh(parts, f"{PREFIX}_lowbake")
    paint_vertex_colour(mesh, wear)
    obj = bpy.data.objects.new(f"{PREFIX}_lowbake", mesh)
    bpy.context.scene.collection.objects.link(obj)
    uvstore.apply_uv(obj, MAPS, wear)
    return obj, parts, anchors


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
    return f"blender -b --factory-startup --python assets/src/meridian/lifter_bake.py -- {wear}"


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
    coll = bpy.data.collections.get("lifter_model") or bpy.data.collections.new("lifter_model")
    if coll.name not in scene.collection.children:
        scene.collection.children.link(coll)
    joined, parts, anchors = joined_low(wear)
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
