"""Tessarine ridge skiff: low-poly game model (entry for assets/tools/export_glb.py and run.sh).

Builds the game mesh from ridge_skiff_geo.py, unwraps one atlas, splits it into named parts with their pivots and wires one
material from the baked maps in ridge_skiff_maps/ (base colour, tangent normal, ORM). Vertex colour: R = TEAM mask (sail
cloth and both sponson sides), G = wear, B = 0. Light-vehicle class, +Y forward, the runner contacts at z 0.

Node tree: the hull carries the mast, sail, jib, the bundled stay, sponsons and the launcher mount; the barrel rides on the mount and
carries anchor_muzzle, so recoil is a move of the barrel node along its local -Y. The runners are roots and carry
anchor_dust_L and anchor_dust_R. The sail turns about the mast foot. Every part is built at rest around its pivot; the damage
of the sail, stays, runners and mount is the node transform (ridge_skiff_states.NODE).

Parameters (globals before exec, or environment):
  WEAR  SANDSWORN_WEAR  100 / 60 / 25 / 0 (0 = wreck)
Run standalone with `blender -b --python-exit-code 1 --python ridge_skiff.py`, or via assets/tools/run.sh.
"""

import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/tessarine/ridge_skiff.py")))
MERIDIAN = os.path.join(HERE, "..", "meridian")
for path in (HERE, MERIDIAN):
    if path not in sys.path:
        sys.path.insert(0, path)
import ridge_skiff_geo as geo
import ridge_skiff_states as states
import ridge_skiff_wear as wearing
import structure_export as export

WEAR = int(globals().get("WEAR", os.environ.get("SANDSWORN_WEAR", "100")))
PREFIX = "ridge_skiff"
MAPS = os.path.join(HERE, "ridge_skiff_maps")
uvstore = export.uvstore
merged_mesh = export.merged_mesh


def bake_command(wear):
    return f"blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/tessarine/ridge_skiff_bake.py -- {wear}"


def paint_vertex_colour(mesh, wear):
    """Corner colours: R = TEAM (face mask, hard edge), G = wear 0..1, B = 0: the state's mean plus centred noise, TEAM lower."""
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


def joined_low(wear=None):
    """The unwrapped single-object low poly with vertex colours, plus the part list and anchors.

    The mesh is built in a fixed order, so the committed wear<N>_uv.npy applies to it loop for loop. A file whose stored
    vertex positions differ from the built mesh is rejected and the mesh is unwrapped again."""
    wear = WEAR if wear is None else wear
    parts, anchors = geo.build(False, wear)
    mesh = merged_mesh(parts, f"{PREFIX}_lowbake")
    paint_vertex_colour(mesh, wear)
    obj = bpy.data.objects.new(f"{PREFIX}_lowbake", mesh)
    bpy.context.scene.collection.objects.link(obj)
    uvstore.apply_uv(obj, MAPS, wear)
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
    mat.name = f"{PREFIX}_tessarine"
    for obj in objs:
        obj.data.materials.append(mat)
    export.add_anchors(coll, anchors)
    export.link_hierarchy(coll, PREFIX, states.PARENT, states.ANCHOR_HOSTS)
    export.apply_node_damage(objs, PREFIX, geo.node_transforms(parts, wear))
    return objs


if globals().get("BUILD", True):
    build()
