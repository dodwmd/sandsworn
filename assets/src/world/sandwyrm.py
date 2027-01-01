"""Sandwyrm: low-poly game model (entry for assets/tools/export_glb.py and run.sh).

Builds the game mesh from sandwyrm_geo.py, unwraps one atlas, splits it into named parts with their pivots, and wires one
material from the baked maps in sandwyrm_maps/ (base colour, tangent normal, ORM). Vertex colour: R = 0 (the wyrm has no
TEAM zone), G = wear (hide scour), B = 0. Wyrm class, +Y forward, z 0 = sand level, the lower body is not modelled.

Node tree: collar (an empty root that never moves) carries the heap and the trunk. The heap is the sand ring, folded inside
the arch at rest and scaled out by the poses; it carries the sand-spray anchors. The trunk carries the plates, wound
patches and head and takes the sinking pose. The head carries anchor_bite, both mandibles and the scoop.
Every node sits on its joint and keeps identity rotation, so a pose is a rotation or move of the node about its own origin.

Parameters (globals before exec, or environment):
  WEAR  SANDSWORN_WEAR  100 / 60 / 25 / 0 (0 = carcass)
Run standalone with `blender -b --python sandwyrm.py`, or via assets/tools/run.sh.
"""

import os
import sys

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/world/sandwyrm.py")))
SHARED = os.path.join(HERE, "..", "meridian")
for path in (HERE, SHARED):
    if path not in sys.path:
        sys.path.insert(0, path)
import sandwyrm_geo as geo
from harvester_geo import hsh
import harvester_uv as uvstore

WEAR = int(globals().get("WEAR", os.environ.get("SANDSWORN_WEAR", "100")))
PREFIX = "sandwyrm"
COLLAR = "collar"
MAPS = os.path.join(HERE, "sandwyrm_maps")
HIDE_REGIONS = (geo.HIDE, geo.RIDGE)
ANCHOR_OWNER = {
    "anchor_spray_head": "heap", "anchor_spray_tail": "heap", "anchor_spray_L": "heap", "anchor_spray_R": "heap",
    "anchor_bite": "head", "anchor_dust_wound": "wound_04",
}


def purge(prefix=PREFIX):
    for obj in list(bpy.data.objects):
        if obj.name.startswith(prefix) or obj.name.startswith("anchor_"):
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


def wear_value(region, co, wear):
    """Scour 0..1: the hide sits at chapter 01 level 3 (0.65 to 0.9) and loses more as it is wounded; tissue stays low."""
    noise = hsh(round(co.x, 2), round(co.y, 2), round(co.z, 2))
    if region in HIDE_REGIONS:
        return min(1.0, 0.62 + 0.24 * noise + (1.0 - wear / 100.0) * 0.22 - 0.08 * co.z)
    return min(1.0, 0.25 + 0.2 * noise + (1.0 - wear / 100.0) * 0.12)


def paint_vertex_colour(mesh, wear):
    """Corner colours: R = 0 (no TEAM zone), G = wear 0..1, B = 0."""
    regions = mesh.attributes["region"].data
    attr = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    data = []
    for poly in mesh.polygons:
        region = int(round(regions[poly.index].value))
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            data.append((0.0, wear_value(region, co, wear), 0.0, 1.0))
    attr.data.foreach_set("color", [c for rgba in data for c in rgba])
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
    return f"blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/world/sandwyrm_bake.py -- {wear}"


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
    mat = bpy.data.materials.new(f"{PREFIX}_hide")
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
    coll = bpy.data.collections.get("sandwyrm_model") or bpy.data.collections.new("sandwyrm_model")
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
    root = bpy.data.objects.new(f"{PREFIX}_{COLLAR}", None)
    coll.objects.link(root)
    link_hierarchy(coll)
    return objs


def owner_name(name):
    """The node a part rides on: plates, wounds and the head on the trunk, jaws on the head, heap and trunk on the collar."""
    if name in ("heap", "trunk"):
        return COLLAR
    return geo.PARENT.get(name, "trunk")


def link_hierarchy(coll):
    """Parents keep their world transform."""
    bpy.context.view_layer.update()
    by_name = {o.name: o for o in coll.objects}

    def adopt(child, parent):
        child.parent = parent
        child.matrix_parent_inverse = parent.matrix_world.inverted()

    for name, obj in by_name.items():
        if obj.type == "MESH":
            owner = owner_name(name.removeprefix(f"{PREFIX}_"))
            if owner is not None:
                adopt(obj, by_name[f"{PREFIX}_{owner}"])
    for anchor, owner in ANCHOR_OWNER.items():
        if anchor in by_name:
            adopt(by_name[anchor], by_name[f"{PREFIX}_{owner}"])


if globals().get("BUILD", True):
    build()
