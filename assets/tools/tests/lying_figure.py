"""Fixture: an infantry-footprint figure lying down, 0.2 tiles high, below the standing height floor of 0.85."""

import bpy

bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.1))
body = bpy.context.object
body.scale = (0.40, 0.55, 0.2)
bpy.ops.object.transform_apply(scale=True)
