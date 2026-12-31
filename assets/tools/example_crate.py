"""Smoke-test model: a 1.0 x 1.0 x 1.0 tile crate, inside the structure-small envelope (1.0 x 1.0 x 0.9-1.5)."""

import bpy

bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.5))
crate = bpy.context.object
crate.name = "crate"
crate.scale = (1.0, 1.0, 1.0)
bpy.ops.object.transform_apply(scale=True)
bevel = crate.modifiers.new("bevel", "BEVEL")
bevel.width = 0.04
bevel.segments = 2

mat = bpy.data.materials.new("crate_mat")
mat.use_nodes = True
bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Base Color"].default_value = (0.6, 0.15, 0.1, 1)
crate.data.materials.append(mat)
