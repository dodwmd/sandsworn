"""Shared model builder for the infantry entries (assets/tools/export_glb.py and run.sh run infantry.py and
meridian_rampart_guard.py, which call into this module).

Builds the game mesh from a geometry module, unwraps one atlas, splits it into named part nodes on their pivots, wires
one material from the baked maps in the model's maps folder (base colour, tangent normal, ORM) and links the node tree
of the model's `parent` and `anchor_owner` tables. Vertex colour: R = TEAM mask, G = wear, B = 0.
"""

import os
import sys
from dataclasses import dataclass

import bmesh
import bpy
from mathutils import Matrix, Quaternion

import figure_data as data
import harvester_uv as uvstore
from harvester_geo import hsh


@dataclass(frozen=True)
class Spec:
    prefix: str
    geo: object
    model: dict
    maps: str
    uv: object = uvstore


def purge(prefix):
    for obj in list(bpy.data.objects):
        if obj.name.startswith((prefix, "smoke_", "anchor_")):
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
            noise = hsh(round(co.x, 2), round(co.y, 2), round(co.z, 2))
            terms.append((is_team, data.NOISE_SPAN * noise - data.HEIGHT_SLOPE * co.z))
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
    flat = []
    for is_team, raw in terms:
        g = data.TARGET_MEAN[wear] + raw - means[is_team] - (data.TEAM_DROP if is_team else 0.0)
        flat += [1.0 if is_team else 0.0, max(0.0, min(1.0, g)), 0.0, 1.0]
    attr = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    attr.data.foreach_set("color", flat)
    mesh.color_attributes.active_color = attr
    mesh.color_attributes.render_color_index = list(mesh.color_attributes).index(attr)


def joined_low(spec, wear):
    """The unwrapped single-object low poly with vertex colours, plus part list.

    The mesh is built in a fixed order, so the committed wear<N>_uv.npy applies to it loop for loop. A file whose
    stored vertex positions differ from the built mesh is rejected and the mesh is unwrapped again."""
    parts, anchors = spec.geo.build(False, wear)
    mesh = merged_mesh(parts, f"{spec.prefix}_lowbake")
    paint_vertex_colour(mesh, wear)
    obj = bpy.data.objects.new(f"{spec.prefix}_lowbake", mesh)
    bpy.context.scene.collection.objects.link(obj)
    spec.uv.apply_uv(obj, spec.maps, wear)
    return obj, parts, anchors


def node_orientation(spec, part):
    """The fire nodes carry the part's accumulated tilt as their rotation; every other node keeps identity."""
    return part.orientation if part.name in spec.model.get("fire", ()) else Quaternion()


def split_parts(spec, joined, parts, collection):
    out = []
    for index, part in enumerate(parts):
        bm = bmesh.new()
        bm.from_mesh(joined.data)
        layer = bm.faces.layers.float["part"]
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if int(round(f[layer])) != index], context="FACES")
        orientation = node_orientation(spec, part)
        to_node = orientation.to_matrix().to_4x4().inverted() @ Matrix.Translation(-part.pivot)
        bmesh.ops.transform(bm, matrix=to_node, verts=bm.verts)
        sub = bpy.data.meshes.new(f"{spec.prefix}_{part.name}")
        bm.to_mesh(sub)
        bm.free()
        for name in ("region", "team", "part"):
            if name in sub.attributes:
                sub.attributes.remove(sub.attributes[name])
        sub.color_attributes.active_color = sub.color_attributes["Color"]
        sub.color_attributes.render_color_index = 0
        obj = bpy.data.objects.new(f"{spec.prefix}_{part.name}", sub)
        obj.location = part.pivot
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = orientation
        collection.objects.link(obj)
        out.append(obj)
    return out


def bake_command(spec, wear):
    return f"blender -b --factory-startup --python assets/src/meridian/figure_bake.py -- {spec.model['key']} {wear}"


def image_from(spec, wear, path, name, colour):
    if not os.path.exists(path):
        sys.exit(f"missing baked map {path}\nbake first: {bake_command(spec, wear)}")
    img = bpy.data.images.load(path, check_existing=False)
    img.name = name
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    img.pack()
    return img


def glb_material(spec, wear):
    """One material in glTF-friendly form: base colour, tangent normal, ORM (R occlusion, G rough, B metal)."""
    mat = bpy.data.materials.new(f"{spec.prefix}_{spec.model['faction']}")
    mat.use_nodes = True
    mat.use_backface_culling = True
    tree = mat.node_tree
    tree.nodes.clear()
    new, link = tree.nodes.new, tree.links.new
    out, bsdf = new("ShaderNodeOutputMaterial"), new("ShaderNodeBsdfPrincipled")
    link(bsdf.outputs["BSDF"], out.inputs["Surface"])
    maps = {}
    for kind, colour in (("base", True), ("normal", False), ("orm", False)):
        node = new("ShaderNodeTexImage")
        node.image = image_from(spec, wear, f"{spec.maps}/wear{wear}_{kind}.png", f"{spec.prefix}_{kind}", colour)
        maps[kind] = node
    nmap, sep = new("ShaderNodeNormalMap"), new("ShaderNodeSeparateColor")
    link(maps["base"].outputs["Color"], bsdf.inputs["Base Color"])
    link(maps["normal"].outputs["Color"], nmap.inputs["Color"])
    link(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    link(maps["orm"].outputs["Color"], sep.inputs["Color"])
    link(sep.outputs["Green"], bsdf.inputs["Roughness"])
    link(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    group = bpy.data.node_groups.get("glTF Material Output") or bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    if not group.interface.items_tree:
        group.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    gnode = new("ShaderNodeGroup")
    gnode.node_tree = group
    link(sep.outputs["Red"], gnode.inputs["Occlusion"])
    return mat


def adopt(child, parent):
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


def link_hierarchy(spec, collection):
    """Parents keep their world transform: parts under the part that moves them, anchors under their host part."""
    bpy.context.view_layer.update()
    by_name = {o.name: o for o in collection.objects}
    for part, owner in spec.model["parent"].items():
        if owner is not None and f"{spec.prefix}_{part}" in by_name:
            adopt(by_name[f"{spec.prefix}_{part}"], by_name[f"{spec.prefix}_{owner}"])
    for anchor, owner in spec.model["anchor_owner"].items():
        if anchor in by_name:
            adopt(by_name[anchor], by_name[f"{spec.prefix}_{owner}"])


def build(spec, wear):
    purge(spec.prefix)
    scene = bpy.context.scene
    name = f"{spec.prefix}_model"
    collection = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if collection.name not in scene.collection.children:
        scene.collection.children.link(collection)
    joined, parts, anchors = joined_low(spec, wear)
    objs = split_parts(spec, joined, parts, collection)
    bpy.data.objects.remove(joined, do_unlink=True)
    mat = glb_material(spec, wear)
    for obj in objs:
        obj.data.materials.append(mat)
    host_orientation = {part.name: node_orientation(spec, part) for part in parts}
    for anchor, position in anchors.items():
        empty = bpy.data.objects.new(anchor, None)
        empty.empty_display_type = "PLAIN_AXES"
        empty.empty_display_size = 0.04
        empty.location = position
        empty.rotation_mode = "QUATERNION"
        empty.rotation_quaternion = host_orientation[spec.model["anchor_owner"][anchor]]
        collection.objects.link(empty)
    link_hierarchy(spec, collection)
    return objs
