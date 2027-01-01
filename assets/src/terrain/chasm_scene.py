"""Blender scene pieces for the chasm review renders: meshes from piece triangles, the chasm and ground materials, sun, sky, camera.

The chasm material is the contract the game renderer has to reproduce (see the GLB material extras): ground, floor and depth mask
are sampled at the world position divided by 4 (no attribute), wall by TEXCOORD_0, COLOR_0 r picks wall over floor,
g is baked AO, and a floor deeper than 0.65 tile is a crack floor: chasm_crack_floor.FORMULA as nodes.
Light is the world sun only.
"""

import math
import os

import bpy
from mathutils import Vector

import chasm_crack_floor
import chasm_shape
import palette

SUN_ELEVATION = math.radians(50)
SUN_AZIMUTH = math.radians(225)
SKY_FILL = "9FB4C9"
FILL_STRENGTH = 0.45
SUN_COLOUR = "FFE9C4"
CAMERA_ELEVATION = 30.0
CAMERA_FOV = 0.8
GROUND_TEXTURES = {".": "sand-open", "r": "rock-bedrock"}
CRACK_DEPTH_RANGE = (-0.55, -0.75)
CRACK_FACTOR = chasm_crack_floor.FACTOR
VALUE_FLOOR = chasm_crack_floor.VALUE_FLOOR_LINEAR
GROUND_SCALE = 1.0 / chasm_shape.GROUND_REPEAT_TILES
AMBIENT = 0.35
WALL_UV_LAYER = "TEXCOORD_0"


def load_image(texdir, name, colorspace):
    image = bpy.data.images.load(os.path.join(texdir, f"{name}.png"))
    image.colorspace_settings.name = colorspace
    return image


def world_sampling(nodes):
    """The ground sampling of the contract: world position divided by 4 tiles, no UV layer."""
    mapping = nodes.new("ShaderNodeMapping")
    mapping.vector_type = "POINT"
    mapping.inputs["Scale"].default_value = (GROUND_SCALE, GROUND_SCALE, 1.0)
    mapping.id_data.links.new(nodes.new("ShaderNodeNewGeometry").outputs["Position"], mapping.inputs["Vector"])
    return mapping.outputs["Vector"]


def texture_node(nodes, texdir, name, colorspace="sRGB", uv_map=None):
    node = nodes.new("ShaderNodeTexImage")
    node.image = load_image(texdir, name, colorspace)
    node.interpolation = "Linear"
    node.extension = "REPEAT"
    if uv_map:
        uv = nodes.new("ShaderNodeUVMap")
        uv.uv_map = uv_map
        node.id_data.links.new(uv.outputs["UV"], node.inputs["Vector"])
    else:
        node.id_data.links.new(world_sampling(nodes), node.inputs["Vector"])
    return node


def feed(node, index, value):
    socket = node.inputs[index]
    if isinstance(value, (int, float)):
        socket.default_value = value if socket.type == "VALUE" else (value, value, value, 1.0)
    else:
        node.id_data.links.new(value, socket)


def math_node(nodes, operation, *inputs):
    node = nodes.new("ShaderNodeMath")
    node.operation = operation
    for index, value in enumerate(inputs):
        feed(node, index, value)
    return node.outputs[0]


def mix_node(nodes, blend_type, factor, a, b):
    node = nodes.new("ShaderNodeMix")
    node.data_type = "RGBA"
    node.blend_type = blend_type
    for index, value in ((0, factor), (6, a), (7, b)):
        feed(node, index, value)
    return node.outputs[2]


def scaled(nodes, colour, factor):
    return mix_node(nodes, "MULTIPLY", 1.0, colour, factor)


def separate(nodes, links, socket):
    node = nodes.new("ShaderNodeSeparateColor")
    links.new(socket, node.inputs["Color"])
    return node


def value_floor_scale(nodes, links, colour):
    """max(1, valueFloorLinear / max(r, g, b)): the hue-preserving value clamp of chasm_crack_floor, as nodes."""
    parts = separate(nodes, links, colour)
    peak = math_node(nodes, "MAXIMUM", math_node(nodes, "MAXIMUM", parts.outputs["Red"], parts.outputs["Green"]), parts.outputs["Blue"])
    return math_node(nodes, "MAXIMUM", 1.0, math_node(nodes, "DIVIDE", VALUE_FLOOR, math_node(nodes, "MAXIMUM", peak, 1e-6)))


def crack_floor_colour(nodes, links, floor, shade):
    darkened = scaled(nodes, scaled(nodes, floor, CRACK_FACTOR), shade)
    return scaled(nodes, darkened, value_floor_scale(nodes, links, darkened))


def crack_floor_mask(nodes, links, wall_flag):
    """1 on a floor deeper than 0.65 tile: a crack floor, never a wall."""
    height = nodes.new("ShaderNodeSeparateXYZ")
    links.new(nodes.new("ShaderNodeNewGeometry").outputs["Position"], height.inputs[0])
    deep = nodes.new("ShaderNodeMapRange")
    deep.clamp = True
    deep.inputs["From Min"].default_value, deep.inputs["From Max"].default_value = CRACK_DEPTH_RANGE
    links.new(height.outputs["Z"], deep.inputs["Value"])
    return math_node(nodes, "MULTIPLY", deep.outputs["Result"], math_node(nodes, "SUBTRACT", 1.0, wall_flag))


def chasm_material(texdir):
    material = bpy.data.materials.new("chasm")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    floor = texture_node(nodes, texdir, "chasm-floor")
    wall = texture_node(nodes, texdir, "chasm-wall", uv_map=WALL_UV_LAYER)
    depth = texture_node(nodes, texdir, "chasm-depth", "Non-Color")
    colour = nodes.new("ShaderNodeVertexColor")
    colour.layer_name = "Color"
    flags = separate(nodes, links, colour.outputs["Color"])
    cracked = crack_floor_mask(nodes, links, flags.outputs["Red"])
    depth_shade = separate(nodes, links, depth.outputs["Color"]).outputs["Red"]
    crack_floor = crack_floor_colour(nodes, links, floor.outputs["Color"], depth_shade)
    shaded = mix_node(nodes, "MIX", cracked, floor.outputs["Color"], crack_floor)
    albedo = mix_node(nodes, "MIX", flags.outputs["Red"], shaded, wall.outputs["Color"])
    occluded = math_node(nodes, "ADD", flags.outputs["Green"], math_node(nodes, "MULTIPLY", math_node(nodes, "SUBTRACT", 1.0, flags.outputs["Green"]), cracked))
    lit = scaled(nodes, albedo, occluded)
    diffuse = nodes.new("ShaderNodeBsdfDiffuse")
    links.new(lit, diffuse.inputs["Color"])
    ambient = nodes.new("ShaderNodeEmission")
    links.new(lit, ambient.inputs["Color"])
    links.new(math_node(nodes, "ADD", AMBIENT, math_node(nodes, "MULTIPLY", 1.0 - AMBIENT, cracked)), ambient.inputs["Strength"])
    total = nodes.new("ShaderNodeAddShader")
    links.new(diffuse.outputs["BSDF"], total.inputs[0])
    links.new(ambient.outputs["Emission"], total.inputs[1])
    links.new(total.outputs["Shader"], nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
    return material


def ground_material(texdir, kind):
    material = bpy.data.materials.new(kind)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
    shader.inputs["Roughness"].default_value = 1.0
    texture = texture_node(nodes, texdir, GROUND_TEXTURES[kind])
    links.new(texture.outputs["Color"], shader.inputs["Base Color"])
    return material


def set_attribute_layers(mesh, faces):
    loops = [vertex for face in faces for vertex in face]
    layer = mesh.uv_layers.new(name=WALL_UV_LAYER)
    layer.data.foreach_set("uv", [c for v in loops for c in (v[5], v[6])])
    colours = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    colours.data.foreach_set("color", [c for v in loops for c in (v[7], v[8], v[9], 1.0)])


def mesh_object(name, faces, material_ids, materials):
    """One object from triangles of 10-field vertices (chasm_shape layout); every triangle has its own vertices."""
    mesh = bpy.data.meshes.new(name)
    verts = [(v[0], v[1], v[2]) for face in faces for v in face]
    mesh.from_pydata(verts, [], [(3 * i, 3 * i + 1, 3 * i + 2) for i in range(len(faces))])
    set_attribute_layers(mesh, faces)
    mesh.polygons.foreach_set("material_index", material_ids)
    for material in materials:
        mesh.materials.append(material)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def material_ids(tagged, kinds):
    """Material slot per triangle: 0 chasm surface, then one slot per ground kind for faces flagged as ground."""
    return [0 if face[0][9] < 0.5 else 1 + kinds.index(kind) for face, kind in tagged]


def ground_quad(x, y):
    def corner(dx, dy):
        return (x + dx, y + dy, 0.0, (x % 4 + dx) / 4, (y % 4 + dy) / 4, 0.0, 0.0, 0.0, 1.0, 1.0)

    a, b, c, d = corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)
    return [(a, b, c), (a, c, d)]


def ground_quads(tile_map, texdir):
    kinds = list(GROUND_TEXTURES)
    faces, ids = [], []
    for (x, y), kind in sorted(tile_map.cells.items()):
        if kind != "~":
            faces += ground_quad(x, y)
            ids += [kinds.index(kind)] * 2
    return mesh_object("ground", faces, ids, [ground_material(texdir, kind) for kind in kinds])


def chasm_object(tagged, texdir):
    kinds = list(GROUND_TEXTURES)
    materials = [chasm_material(texdir)] + [ground_material(texdir, kind) for kind in kinds]
    return mesh_object("chasm", [face for face, _ in tagged], material_ids(tagged, kinds), materials)


def sky_world():
    world = bpy.data.worlds.new("sky")
    background = next(node for node in world.node_tree.nodes if node.type == "BACKGROUND")
    background.inputs["Color"].default_value = (*palette.hex_to_linear(SKY_FILL), 1.0)
    background.inputs["Strength"].default_value = FILL_STRENGTH
    return world


def add_sun(scene):
    light = bpy.data.lights.new("sun", "SUN")
    light.color = palette.hex_to_linear(SUN_COLOUR)
    light.energy = math.pi / math.sin(SUN_ELEVATION) * 0.9
    toward = Vector((math.cos(SUN_ELEVATION) * math.cos(SUN_AZIMUTH), math.cos(SUN_ELEVATION) * math.sin(SUN_AZIMUTH), math.sin(SUN_ELEVATION)))
    sun = bpy.data.objects.new("sun", light)
    sun.rotation_euler = (-toward).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    scene.world = sky_world()


def add_camera(scene, centre, distance, azimuth_degrees, elevation_degrees=CAMERA_ELEVATION):
    azimuth, elevation = math.radians(azimuth_degrees), math.radians(elevation_degrees)
    offset = Vector((math.sin(azimuth) * math.cos(elevation), -math.cos(azimuth) * math.cos(elevation), math.sin(elevation))) * distance
    camera = bpy.data.objects.new("rts", bpy.data.cameras.new("rts"))
    camera.data.sensor_fit = "VERTICAL"
    camera.data.angle = CAMERA_FOV
    camera.location = Vector((centre[0], centre[1], 0.0)) + offset
    camera.rotation_euler = (-offset).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(camera)
    scene.camera = camera


def configure_scene(width, height, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 6
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.seed = 0
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "Standard"
    return scene
