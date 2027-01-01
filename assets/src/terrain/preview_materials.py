"""Ground materials of the preview level, sampled at the world position as the chasm contract says, so flat tiles and chasm ground faces agree.

Albedo repeats every 4 tiles (slab every 2). Rock adds the pit normal, 2 repeats per tile, as a world space normal: on flat
ground tangent space (u east, v north, green up) is world space, and the chasm mesh has no ground tangents to build it from.
"""

import bpy

import chasm_scene
from preview_level import TEXTURE_DIR

SLAB_TILES_PER_REPEAT = 2
PIT_REPEATS_PER_TILE = 2.0
PIT_STRENGTH = 0.8


def tiles_per_repeat(name):
    return SLAB_TILES_PER_REPEAT if name == "slab" else 4


def positioned(nodes, scale):
    mapping = nodes.new("ShaderNodeMapping")
    mapping.vector_type = "POINT"
    mapping.inputs["Scale"].default_value = (scale, scale, 1.0)
    mapping.id_data.links.new(nodes.new("ShaderNodeNewGeometry").outputs["Position"], mapping.inputs["Vector"])
    return mapping.outputs["Vector"]


def image_node(nodes, name, colorspace, scale):
    node = nodes.new("ShaderNodeTexImage")
    node.image = chasm_scene.load_image(TEXTURE_DIR, name, colorspace)
    node.interpolation = "Linear"
    node.extension = "REPEAT"
    node.id_data.links.new(positioned(nodes, scale), node.inputs["Vector"])
    return node


def vector_op(nodes, operation, *inputs):
    node = nodes.new("ShaderNodeVectorMath")
    node.operation = operation
    for index, value in enumerate(inputs):
        if isinstance(value, tuple):
            node.inputs[index].default_value = value
        else:
            node.id_data.links.new(value, node.inputs[index])
    return node.outputs["Vector"]


def pit_normal(nodes):
    texel = image_node(nodes, "pit-normal", "Non-Color", PIT_REPEATS_PER_TILE).outputs["Color"]
    signed = vector_op(nodes, "MULTIPLY_ADD", texel, (2.0, 2.0, 2.0), (-1.0, -1.0, -1.0))
    tilted = vector_op(nodes, "MULTIPLY", signed, (PIT_STRENGTH, PIT_STRENGTH, 1.0))
    return vector_op(nodes, "NORMALIZE", tilted)


def ground_material(name):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
    shader.inputs["Roughness"].default_value = 1.0
    albedo = image_node(nodes, name, "sRGB", 1.0 / tiles_per_repeat(name))
    links.new(albedo.outputs["Color"], shader.inputs["Base Color"])
    if name.startswith("rock"):
        links.new(pit_normal(nodes), shader.inputs["Normal"])
    return material


def image_material(name, path):
    """A flat colour image on a plane with its own UVs: the composed glint field."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
    shader.inputs["Roughness"].default_value = 1.0
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = bpy.data.images.load(path)
    texture.image.colorspace_settings.name = "sRGB"
    texture.interpolation = "Linear"
    texture.extension = "CLIP"
    links.new(texture.outputs["Color"], shader.inputs["Base Color"])
    return material


def cached_materials(names):
    return {name: ground_material(name) for name in sorted(set(names))}
