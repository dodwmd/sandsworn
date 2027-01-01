"""Fixture: a block on the ground sized by SANDSWORN_PROP_SIZE ("x,y,z" in tiles, default a 0.98 x 0.98 x 1.1 boulder box)."""

import os

import bpy

size = [float(v) for v in os.environ.get("SANDSWORN_PROP_SIZE", "0.98,0.98,1.1").split(",")]
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, size[2] / 2))
block = bpy.context.object
block.scale = size
bpy.ops.object.transform_apply(scale=True)
