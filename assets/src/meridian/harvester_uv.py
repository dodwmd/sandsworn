"""Committed UV storage for the harvester atlas.

Each wear<N>_uv.npy holds one row per mesh loop: x, y, z of the loop's vertex, then u, v. A file is applied only
when the stored positions match the freshly built mesh loop for loop; otherwise the mesh is unwrapped again.
"""

import math
import os

import bpy
import numpy as np

POSITION_TOLERANCE = 1e-5


def uv_path(maps_dir, wear):
    return os.path.join(maps_dir, f"wear{wear}_uv.npy")


def loop_positions(mesh):
    vertex_of_loop = np.empty(len(mesh.loops), np.int32)
    mesh.loops.foreach_get("vertex_index", vertex_of_loop)
    positions = np.empty(len(mesh.vertices) * 3, np.float32)
    mesh.vertices.foreach_get("co", positions)
    return positions.reshape(-1, 3)[vertex_of_loop]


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


def save_uv(obj, maps_dir, wear):
    mesh = obj.data
    coords = np.empty(len(mesh.loops) * 2, np.float32)
    mesh.uv_layers.active.data.foreach_get("uv", coords)
    rows = np.concatenate([loop_positions(mesh), coords.reshape(-1, 2)], axis=1)
    os.makedirs(maps_dir, exist_ok=True)
    np.save(uv_path(maps_dir, wear), rows.astype(np.float32))


def stored_rows(mesh, path):
    """The stored rows when they belong to this mesh, else None."""
    if not os.path.exists(path):
        return None
    rows = np.load(path)
    if rows.shape != (len(mesh.loops), 5):
        return None
    if not np.allclose(rows[:, :3], loop_positions(mesh), rtol=0.0, atol=POSITION_TOLERANCE):
        return None
    return rows


def load_uv(obj, maps_dir, wear):
    mesh = obj.data
    rows = stored_rows(mesh, uv_path(maps_dir, wear))
    if rows is None:
        return False
    layer = mesh.uv_layers.active or mesh.uv_layers.new(name="UVMap")
    layer.data.foreach_set("uv", np.ascontiguousarray(rows[:, 3:5]).ravel())
    return True


def apply_uv(obj, maps_dir, wear):
    """Load the committed UVs, or unwrap and write a new file that must be committed together with a rebake."""
    if load_uv(obj, maps_dir, wear):
        return
    unwrap(obj)
    save_uv(obj, maps_dir, wear)
    print(
        f"UV_REGENERATED {uv_path(maps_dir, wear)} did not match the built mesh; "
        f"unwrapped again. Rebake wear {wear} and commit the new file."
    )
