"""Atlas layout for cloth models: visible faces unwrapped and packed, hidden faces on two shared texel patches.

Chapter 11 section 2: a back face that the 30 degree camera cannot see (an awning underside, an inner face against a frame)
maps to one small shared patch, so it takes no unique atlas space and the visible cloth keeps its texel density. The patch for
TEAM undersides is separate, so the neutral grey of the TEAM zone never mixes with coloured cloth. The layout is stored and
checked by harvester_uv (per-loop vertex positions and UVs).
"""

import math

import bpy
import numpy as np

import harvester_uv as uvstore
import tess_palette as pal
from tess_atlas import PATCH_ORIGIN, PATCH_SIZE, VISIBLE_SCALE

QUAD_CORNERS = ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))


def region_flags(mesh):
    """(hidden, team) per polygon."""
    region = np.empty(len(mesh.polygons), np.float32)
    mesh.attributes["region"].data.foreach_get("value", region)
    rounded = np.round(region).astype(int)
    return np.isin(rounded, pal.HIDDEN_REGIONS), rounded == pal.HIDDEN_TEAM


def unwrap_visible(obj, hidden):
    mesh = obj.data
    mesh.polygons.foreach_set("hide", hidden)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(80), island_margin=0.003, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=0.003, rotate=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    mesh.polygons.foreach_set("hide", np.zeros(len(mesh.polygons), bool))


def place_hidden(obj, hidden, team):
    """Visible islands shrink to leave the patch strip free; every hidden polygon takes its corners from a patch."""
    mesh = obj.data
    layer = mesh.uv_layers.active.data
    uv = np.empty(len(mesh.loops) * 2, np.float32)
    layer.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    for poly in mesh.polygons:
        loops = list(poly.loop_indices)
        if not hidden[poly.index]:
            uv[loops] *= VISIBLE_SCALE
            continue
        origin = PATCH_ORIGIN[bool(team[poly.index])]
        for k, loop in enumerate(loops):
            corner = QUAD_CORNERS[k % 4]
            uv[loop] = (origin[0] + PATCH_SIZE * corner[0], origin[1] + PATCH_SIZE * corner[1])
    layer.foreach_set("uv", np.ascontiguousarray(uv).ravel())


def apply_uv(obj, maps_dir, wear):
    """Load the committed layout, or unwrap and write a new file that must be committed together with a rebake."""
    if uvstore.load_uv(obj, maps_dir, wear):
        return
    hidden, team = region_flags(obj.data)
    unwrap_visible(obj, hidden)
    place_hidden(obj, hidden, team)
    uvstore.save_uv(obj, maps_dir, wear)
    print(
        f"UV_REGENERATED {uvstore.uv_path(maps_dir, wear)} did not match the built mesh; "
        f"unwrapped again. Rebake wear {wear} and commit the new file."
    )
