"""Model-entry helpers shared by every Meridian structure (low-poly game mesh, vertex colour, node tree, glTF material).

A structure entry file (slab_works.py) keeps only its names and calls these. Vertex colour: R = TEAM mask, G = wear, B = 0.
The glTF material is one set of three maps baked by structure_bake (base colour, tangent normal, ORM). Parts are split back
out of the joined, unwrapped mesh with their pivots as node origins; parents and anchor hosts follow the geometry module.
"""

import os
import sys

import bmesh
import bpy
from mathutils import Matrix

import harvester_uv as uvstore
import lifter_wear as wearing
from harvester_geo import hsh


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


def joined_low(geo, prefix, maps, wear):
    """The unwrapped single-object low poly with vertex colours, plus the part list and anchors.

    The mesh is built in a fixed order, so the committed wear<N>_uv.npy applies to it loop for loop. A file whose stored
    vertex positions differ from the built mesh is rejected and the mesh is unwrapped again."""
    parts, anchors = geo.build(False, wear)
    mesh = merged_mesh(parts, f"{prefix}_lowbake")
    paint_vertex_colour(mesh, wear)
    obj = bpy.data.objects.new(f"{prefix}_lowbake", mesh)
    bpy.context.scene.collection.objects.link(obj)
    uvstore.apply_uv(obj, maps, wear)
    return obj, parts, anchors


def split_parts(joined, parts, collection, prefix):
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
        bmesh.ops.translate(bm, vec=-part.pivot, verts=bm.verts)
        sub = bpy.data.meshes.new(f"{prefix}_{part.name}")
        bm.to_mesh(sub)
        bm.free()
        for name in ("region", "team", "part"):
            if name in sub.attributes:
                sub.attributes.remove(sub.attributes[name])
        sub.color_attributes.active_color = sub.color_attributes["Color"]
        sub.color_attributes.render_color_index = 0
        obj = bpy.data.objects.new(f"{prefix}_{part.name}", sub)
        obj.location = part.pivot
        collection.objects.link(obj)
        out.append(obj)
    return out


def image_from(path, name, colour, bake_command):
    if not os.path.exists(path):
        sys.exit(f"missing baked map {path}\nbake first: {bake_command}")
    img = bpy.data.images.load(path, check_existing=False)
    img.name = name
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    img.pack()
    return img


def glb_material(prefix, maps, maps_prefix, bake_command):
    """One material in glTF-friendly form: base colour, tangent normal, ORM (R occlusion, G rough, B metal)."""
    mat = bpy.data.materials.new(f"{prefix}_meridian")
    mat.use_nodes = True
    mat.use_backface_culling = True
    tree = mat.node_tree
    tree.nodes.clear()
    new, link = tree.nodes.new, tree.links.new
    out, bsdf = new("ShaderNodeOutputMaterial"), new("ShaderNodeBsdfPrincipled")
    link(bsdf.outputs["BSDF"], out.inputs["Surface"])
    base, nrm, orm = (new("ShaderNodeTexImage") for _ in range(3))
    for node, kind, colour in ((base, "base", True), (nrm, "normal", False), (orm, "orm", False)):
        node.image = image_from(f"{maps}/{maps_prefix}_{kind}.png", f"{prefix}_{kind}", colour, bake_command)
    nmap, sep = new("ShaderNodeNormalMap"), new("ShaderNodeSeparateColor")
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


def add_anchors(collection, anchors):
    for name, pos in anchors.items():
        empty = bpy.data.objects.new(name, None)
        empty.empty_display_type = "PLAIN_AXES"
        empty.empty_display_size = 0.04
        empty.location = pos
        collection.objects.link(empty)


def link_hierarchy(collection, prefix, parents, anchor_hosts):
    """Parents keep their world transform: a child part under the part that moves it, an anchor under its host part."""
    bpy.context.view_layer.update()
    by_name = {o.name: o for o in collection.objects}

    def adopt(child, parent):
        child.parent = parent
        child.matrix_parent_inverse = parent.matrix_world.inverted()

    for part, parent in parents.items():
        if f"{prefix}_{part}" in by_name and f"{prefix}_{parent}" in by_name:
            adopt(by_name[f"{prefix}_{part}"], by_name[f"{prefix}_{parent}"])
    for anchor, host in anchor_hosts.items():
        if anchor in by_name:
            adopt(by_name[anchor], by_name[f"{prefix}_{host}"])


def apply_node_damage(objs, prefix, transforms):
    """Parts that animate carry their damage as the node transform: the mesh stays at rest around its pivot."""
    bpy.context.view_layer.update()
    by_name = {o.name: o for o in objs}
    for name, matrix in transforms.items():
        obj = by_name.get(f"{prefix}_{name}")
        if obj is not None:
            obj.matrix_world = matrix @ Matrix.Translation(obj.matrix_world.translation)
    bpy.context.view_layer.update()


def build_model(prefix, geo, maps, wear, bake_command):
    purge(prefix)
    scene = bpy.context.scene
    coll = bpy.data.collections.get(f"{prefix}_model") or bpy.data.collections.new(f"{prefix}_model")
    if coll.name not in scene.collection.children:
        scene.collection.children.link(coll)
    joined, parts, anchors = joined_low(geo, prefix, maps, wear)
    objs = split_parts(joined, parts, coll, prefix)
    bpy.data.objects.remove(joined, do_unlink=True)
    mat = glb_material(prefix, maps, f"wear{wear}", bake_command)
    for obj in objs:
        obj.data.materials.append(mat)
    add_anchors(coll, anchors)
    link_hierarchy(coll, prefix, geo.PARENT, geo.ANCHOR_HOSTS)
    apply_node_damage(objs, prefix, geo.node_transforms(parts))
    return objs
