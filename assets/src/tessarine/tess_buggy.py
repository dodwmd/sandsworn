"""Tessarine scout buggy: low-poly game model (entry for assets/tools/export_glb.py and run.sh).

Builds the game mesh from tess_buggy_geo.py, lays out one atlas (tess_uv: hidden cloth faces share two texel patches),
splits it into named parts with their pivots and wires one material from the baked maps in tess_buggy_maps/ (base colour,
tangent normal, ORM). Vertex colour: R = TEAM mask, G = wear, B = 0. Light-vehicle class, +Y forward, base at z 0.

The pipeline helpers are the Meridian structure ones (structure_export, harvester_uv): node tree, anchors, glTF material.
Node tree: the body carries the hoop (which carries the sail and the visor), the gun post (which carries the gun), the bonnet,
doors, seat, floor, rack and ribbons; the wheels stay at the root; anchors sit under their host part. Every part is built at rest
and carries its damage as the node transform (tess_buggy_states).

Parameters (globals before exec, or environment):
  WEAR  SANDSWORN_WEAR  100 / 60 / 25 / 0 (0 = wreck)
Run standalone with `blender -b --python-exit-code 1 --python tess_buggy.py`, or via assets/tools/export_glb.py.
"""

import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/tessarine/tess_buggy.py")))
for folder in (os.path.join(HERE, "..", "meridian"), HERE):
    folder = os.path.normpath(folder)
    if folder not in sys.path:
        sys.path.insert(0, folder)
import structure_export as export
import tess_buggy_geo as geo
import tess_uv
import tess_buggy_wear as wearing

WEAR = int(globals().get("WEAR", os.environ.get("SANDSWORN_WEAR", "100")))
PREFIX = "scout_buggy"
MAPS = os.path.join(HERE, "tess_buggy_maps")
MATERIAL_NAME = "scout_buggy_tessarine"


merged_mesh = export.merged_mesh
uvstore = tess_uv.uvstore


def paint_vertex_colour(mesh, wear):
    """Corner colours: R = TEAM (face mask, hard edge), G = wear 0..1, B = 0.

    G is the state's target mean plus the centred noise; TEAM corners sit `TEAM_DROP` below the target."""
    terms = export.corner_wear_terms(mesh)
    means = export.group_means(terms)
    flat = []
    for is_team, raw in terms:
        g = wearing.TARGET_MEAN[wear] + raw - means[is_team] - (wearing.TEAM_DROP if is_team else 0.0)
        flat += [1.0 if is_team else 0.0, max(0.0, min(1.0, g)), 0.0, 1.0]
    attr = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    attr.data.foreach_set("color", flat)
    mesh.color_attributes.active_color = attr
    mesh.color_attributes.render_color_index = list(mesh.color_attributes).index(attr)


def bake_command(wear):
    return f"blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/tessarine/tess_buggy_bake.py -- {wear}"


def low_object(wear):
    """The merged, painted low poly of one state with no UVs yet, plus the part list and anchors."""
    parts, anchors = geo.build(False, wear)
    mesh = merged_mesh(parts, f"{PREFIX}_lowbake")
    paint_vertex_colour(mesh, wear)
    obj = bpy.data.objects.new(f"{PREFIX}_lowbake", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj, parts, anchors


def joined_low(wear=None):
    """The unwrapped single-object low poly with vertex colours, plus the part list and anchors.

    The mesh is built in a fixed order, so the committed wear<N>_uv.npy applies to it loop for loop. A file whose stored
    vertex positions differ from the built mesh is rejected and the mesh is unwrapped again."""
    wear = WEAR if wear is None else wear
    obj, parts, anchors = low_object(wear)
    tess_uv.apply_uv(obj, MAPS, wear)
    return obj, parts, anchors


def build(wear=None):
    wear = WEAR if wear is None else wear
    export.purge(PREFIX)
    scene = bpy.context.scene
    coll = bpy.data.collections.get(f"{PREFIX}_model") or bpy.data.collections.new(f"{PREFIX}_model")
    if coll.name not in scene.collection.children:
        scene.collection.children.link(coll)
    joined, parts, anchors = joined_low(wear)
    objs = export.split_parts(joined, parts, coll, PREFIX)
    bpy.data.objects.remove(joined, do_unlink=True)
    mat = export.glb_material(PREFIX, MAPS, f"wear{wear}", bake_command(wear))
    mat.name = MATERIAL_NAME
    for obj in objs:
        obj.data.materials.append(mat)
    export.add_anchors(coll, anchors)
    export.link_hierarchy(coll, PREFIX, geo.parents(wear), geo.ANCHOR_HOSTS)
    export.apply_node_damage(objs, PREFIX, geo.node_transforms(parts))
    return objs


if globals().get("BUILD", True):
    build()
