"""Render the glint field passes: Cycles evaluates a procedural graph and writes three scalar fields as float RGB.

The plane carries a periodic margin that bake.render_pixels crops, so the pixel filter never meets an image edge.
"""

import bake
import glint
from tiling import new_graph

FIELD_SAMPLES = 8
PASSES = {
    "hairline": glint.hairline_fields,
    "rosette": glint.rosette_fields,
    "macro": glint.macro_fields,
    "normal": glint.normal_fields,
}


def field_material(builder):
    g, material = new_graph()
    combined = g.node("ShaderNodeCombineXYZ")
    for index, socket in enumerate(builder(g)):
        if isinstance(socket, float):
            combined.inputs[index].default_value = socket
        else:
            g.tree.links.new(socket, combined.inputs[index])
    emission = g.node("ShaderNodeEmission")
    g.tree.links.new(combined.outputs[0], emission.inputs["Color"])
    return bake.finish_material(g, material, emission.outputs["Emission"])


def render_field(name, size_px, workdir):
    scene, total = bake.reset_scene(size_px, FIELD_SAMPLES)
    bake.add_plane(size_px).data.materials.append(field_material(PASSES[name]))
    bake.add_camera(scene, size_px, total)
    frame = bake.render_pixels(scene, workdir)
    print(f"FIELD {name} {size_px}px", flush=True)
    return frame
