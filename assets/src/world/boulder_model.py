"""Builds the boulder game model: one atlas, one material, named part nodes on their pivots, the state's node tree.

Reuses the figure pipeline for the parts that are not boulder-specific (merge, split on pivots, material wiring,
parenting). Vertex colour: R = 0 (no TEAM zone), G = wear (from height on weathered rock, low on a fresh break face), B = 0.
"""

import os
import sys

import bpy

import figure_model as figures
import harvester_uv as uvstore
from boulder_stack import FRESH
from harvester_geo import hsh

WEAR_BASE, WEAR_TOP, WEAR_NOISE, TOP_HEIGHT, FRESH_WEAR = 0.5, 0.8, 0.04, 1.1, 0.1
STANDING_TREE = {
    "parent": {"body": None, "pedestal": "body", "cap": "body", "shoulder": "body", "foot_pile": "body",
               "chunk_shifted": "body"},
    "anchor_owner": {"anchor_blast": "body", "anchor_dust": "body"},
}
LOOSE_TREE = {"parent": {f"chunk_{i}": None for i in range(1, 6)}, "anchor_owner": {}}


def spec_for(geo, maps, wear):
    tree = LOOSE_TREE if wear == geo.DESTRUCTION else STANDING_TREE
    return figures.Spec("boulder", geo, {"id": "boulder", **tree}, maps)


def corner_wear(co, fresh):
    height = max(0.0, min(1.0, co.z / TOP_HEIGHT))
    noise = hsh(round(co.x, 2), round(co.y, 2), round(co.z, 2)) - 0.5
    base = FRESH_WEAR if fresh else WEAR_BASE + (WEAR_TOP - WEAR_BASE) * height
    return max(0.0, min(1.0, base + WEAR_NOISE * noise))


def paint_vertex_colour(mesh):
    flat = []
    region = mesh.attributes["region"].data
    for poly in mesh.polygons:
        fresh = round(region[poly.index].value) == FRESH
        for li in poly.loop_indices:
            flat += [0.0, corner_wear(mesh.vertices[mesh.loops[li].vertex_index].co, fresh), 0.0, 1.0]
    attr = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    attr.data.foreach_set("color", flat)
    mesh.color_attributes.active_color = attr
    mesh.color_attributes.render_color_index = list(mesh.color_attributes).index(attr)


def joined_low(geo, maps, wear):
    """The unwrapped single-object low poly with vertex colours; UVs come from the committed wear<N>_uv.npy."""
    parts, anchors = geo.build(False, wear)
    mesh = figures.merged_mesh(parts, "boulder_lowbake")
    paint_vertex_colour(mesh)
    obj = bpy.data.objects.new("boulder_lowbake", mesh)
    bpy.context.scene.collection.objects.link(obj)
    uvstore.apply_uv(obj, maps, wear)
    return obj, parts, anchors


def require_maps(maps, wear):
    missing = [f"{maps}/wear{wear}_{kind}.png" for kind in ("base", "normal", "orm")
               if not os.path.exists(f"{maps}/wear{wear}_{kind}.png")]
    if missing:
        sys.exit(f"missing baked map {missing[0]}\nbake first: blender -b --factory-startup --python-exit-code 1 "
                 f"--python assets/src/world/boulder_bake.py -- {wear}")


def add_anchors(anchors, collection):
    for name, position in anchors.items():
        empty = bpy.data.objects.new(name, None)
        empty.empty_display_type = "PLAIN_AXES"
        empty.empty_display_size = 0.04
        empty.location = position
        collection.objects.link(empty)


def build(geo, maps, wear):
    require_maps(maps, wear)
    spec = spec_for(geo, maps, wear)
    figures.purge(spec.prefix)
    collection = bpy.data.collections.new("boulder_model")
    bpy.context.scene.collection.children.link(collection)
    joined, parts, anchors = joined_low(geo, maps, wear)
    objs = figures.split_parts(spec, joined, parts, collection)
    bpy.data.objects.remove(joined, do_unlink=True)
    material = figures.glb_material(spec, wear)
    for obj in objs:
        obj.data.materials.append(material)
    add_anchors(anchors, collection)
    figures.link_hierarchy(spec, collection)
    return objs
