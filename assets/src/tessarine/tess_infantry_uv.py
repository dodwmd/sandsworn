"""Atlas layout of the Tessarine infantry: the harvester_uv unwrap, with every HIDDEN face mapped onto one shared texel patch.

A hidden face is the inner skin of a cloth slab against the body or the inner wall of the mantle collar. It is never seen,
so it takes no unique atlas space and the visible cloth keeps its texel density (chapter 11 section 2). The committed
wear<N>_uv.npy, its guard against a changed mesh and the file format are harvester_uv's.
"""

import math

import harvester_uv as uvstore
from tess_infantry_palette import HIDDEN, PATCH_ORIGIN, PATCH_SIZE, VISIBLE_SCALE


def hidden_polygons(mesh):
    regions = mesh.attributes["region"].data
    return [poly for poly in mesh.polygons if int(round(regions[poly.index].value)) == HIDDEN]


def patch_point(corner, count):
    angle = 2 * math.pi * corner / count
    half = PATCH_SIZE / 2
    return PATCH_ORIGIN[0] + half * (1 + math.cos(angle)), PATCH_ORIGIN[1] + half * (1 + math.sin(angle))


def share_hidden_patch(mesh):
    layer = mesh.uv_layers.active.data
    for loop in layer:
        loop.uv = (loop.uv.x * VISIBLE_SCALE, loop.uv.y * VISIBLE_SCALE)
    for poly in hidden_polygons(mesh):
        for corner, index in enumerate(poly.loop_indices):
            layer[index].uv = patch_point(corner, poly.loop_total)


def apply_uv(obj, maps_dir, wear):
    """Load the committed UVs, or unwrap, share the hidden patch and write a new file that must be committed with a rebake."""
    if uvstore.load_uv(obj, maps_dir, wear):
        return
    uvstore.unwrap(obj)
    share_hidden_patch(obj.data)
    uvstore.save_uv(obj, maps_dir, wear)
    print(f"UV_REGENERATED {uvstore.uv_path(maps_dir, wear)} did not match the built mesh; unwrapped again. Rebake wear {wear} and commit the new file.")
