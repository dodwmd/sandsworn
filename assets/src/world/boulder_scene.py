"""Preview scene for the boulder renders: sky, low sun, tile-grid ground (sand, rock, chasm mock) and cameras.

Preview only. The sand and rock colours are the base hexes of chapter 01 5.2 and 5.3; the chasm is a dark recessed mock
(the chasm model is a separate issue) so the boulder can be judged beside it. 1 Blender unit is 1 tile.
"""

import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector

import harvester_paint as hp

SAND_LOW, SAND_HIGH = "9A7A50", "C2A070"
ROCK_LOW, ROCK_HIGH = "4F4841", "6C635A"
CHASM_WALL, CHASM_DEEP = "3A322B", "0D0B09"
CHASM_DEPTH = 0.7
RTS_ELEVATION = math.radians(30)
RTS_FOV = 0.8


def configure(samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device, scene.cycles.samples = "CPU", samples
    scene.cycles.use_denoising, scene.cycles.seed, scene.cycles.use_animated_seed = True, 3, False
    scene.cycles.max_bounces = 6
    scene.render.threads_mode, scene.render.threads = "FIXED", 6
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = -0.9
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False


def add_sun(name, energy, colour, angle, elevation_deg, azimuth_deg):
    light = bpy.data.lights.new(name, "SUN")
    light.energy, light.color, light.angle = energy, colour, math.radians(angle)
    obj = bpy.data.objects.new(name, light)
    obj.rotation_euler = (math.radians(90 - elevation_deg), 0, math.radians(azimuth_deg))
    bpy.context.scene.collection.objects.link(obj)


def add_sky():
    world = bpy.data.worlds.new("preview_sky")
    world.use_nodes = True
    nodes = world.node_tree.nodes
    nodes.clear()
    sky = nodes.new("ShaderNodeTexSky")
    sky.sky_type, sky.sun_disc = "MULTIPLE_SCATTERING", False
    sky.sun_elevation, sky.sun_rotation, sky.aerosol_density = math.radians(22), math.radians(210), 2.2
    background = nodes.new("ShaderNodeBackground")
    background.inputs["Strength"].default_value = 0.34
    out = nodes.new("ShaderNodeOutputWorld")
    warm = hp.Graph(world.node_tree).mix(0.55, sky.outputs["Color"], (0.62, 0.50, 0.38, 1.0))
    world.node_tree.links.new(warm, background.inputs["Color"])
    world.node_tree.links.new(background.outputs["Background"], out.inputs["Surface"])
    bpy.context.scene.world = world


def add_lighting():
    add_sky()
    add_sun("key_sun", 4.4, (1.0, 0.78, 0.52), 1.2, 23, -34)
    add_sun("fill_sun", 0.5, (1.0, 0.93, 0.84), 5.0, 50, 140)


def ground_material(name, low, high, scale):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    g = hp.Graph(mat.node_tree)
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    coord = g.node("ShaderNodeTexCoord").outputs["Object"]
    tone = g.ramp(g.math("ADD", g.noise(coord, scale, 5.0), g.math("MULTIPLY", g.noise(coord, scale * 40, 2.0), 0.25)), 0.35, 0.75)
    g.l.new(g.mix(tone, (*hp.lin(low), 1.0), (*hp.lin(high), 1.0)), bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.95
    return mat


def grid_mesh(name, build):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    build(bm)
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def flat_tiles(bm, tiles, z=0.0):
    for x, y in tiles:
        corners = [bm.verts.new((x + dx - 0.5, y + dy - 0.5, z)) for dx, dy in ((0, 0), (1, 0), (1, 1), (0, 1))]
        bm.faces.new(corners)


def chasm_tiles(bm, tiles):
    """One recessed area: a floor CHASM_DEPTH below the rim and a wall on every edge that borders a non-chasm tile."""
    tile_set = set(tiles)
    for x, y in tiles:
        flat_tiles(bm, [(x, y)], -CHASM_DEPTH)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if (x + dx, y + dy) not in tile_set:
                wall(bm, x, y, dx, dy)


def wall(bm, x, y, dx, dy):
    """A quad down from the rim along the tile edge facing (dx, dy), its normal pointing into the chasm."""
    px, py = x + dx / 2, y + dy / 2
    ax, ay = px - dy / 2, py + dx / 2
    bx, by = px + dy / 2, py - dx / 2
    verts = [bm.verts.new(p) for p in ((ax, ay, 0.0), (bx, by, 0.0), (bx, by, -CHASM_DEPTH), (ax, ay, -CHASM_DEPTH))]
    face = bm.faces.new(verts)
    if face.normal.dot(Vector((-dx, -dy, 0.0))) < 0:
        face.normal_flip()


def chasm_material():
    mat = bpy.data.materials.new("chasm")
    mat.use_nodes = True
    g = hp.Graph(mat.node_tree)
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    xyz = g.node("ShaderNodeSeparateXYZ")
    g.l.new(g.node("ShaderNodeTexCoord").outputs["Object"], xyz.inputs[0])
    depth = g.ramp(xyz.outputs["Z"], -CHASM_DEPTH, 0.0)
    shade = g.mix(g.ramp(g.noise(g.node("ShaderNodeTexCoord").outputs["Object"], 6.0, 4.0), 0.3, 0.7), (*hp.lin(CHASM_WALL), 1.0), (*hp.lin("4C4238"), 1.0))
    g.l.new(g.mix(depth, (*hp.lin(CHASM_DEEP), 1.0), shade), bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.95
    return mat


def add_ground(sand, rock, chasm):
    kinds = (("sand", sand, flat_tiles, ground_material("sand", SAND_LOW, SAND_HIGH, 3.0)),
             ("rock", rock, flat_tiles, ground_material("rock", ROCK_LOW, ROCK_HIGH, 4.0)),
             ("chasm", chasm, chasm_tiles, chasm_material()))
    for name, tiles, build, material in kinds:
        if tiles:
            mesh = grid_mesh(name, lambda bm, build=build, tiles=tiles: build(bm, tiles))
            mesh.materials.append(material)
            bpy.context.scene.collection.objects.link(bpy.data.objects.new(name, mesh))


def tile_block(x0, x1, y0, y1):
    return [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]


def orbit_camera(centre, radius, azimuth_deg, elevation_deg, fov=0.45):
    az, el = math.radians(azimuth_deg), math.radians(elevation_deg)
    offset = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    return make_camera(Vector(centre) + offset * (radius / math.sin(fov / 2) * 1.05), centre, fov)


def make_camera(location, target, fov):
    data = bpy.data.cameras.new("cam")
    data.sensor_fit, data.angle_y, data.clip_end = "VERTICAL", fov, 500
    obj = bpy.data.objects.new("cam", data)
    obj.location = location
    obj.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(obj)
    return obj


def rts_camera(target, distance, height):
    """The game camera: 30 degrees above horizontal, vertical fov 0.8 rad at 1080p, cropped to `height` pixels."""
    crop_fov = 2 * math.atan(math.tan(RTS_FOV / 2) * height / 1080)
    offset = Vector((0, -math.cos(RTS_ELEVATION), math.sin(RTS_ELEVATION))) * distance
    return make_camera(Vector(target) + offset, target, crop_fov)


def render(camera, path, width, height):
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = width, height, 100
    scene.camera = camera
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def pixels(path):
    image = bpy.data.images.load(path)
    width, height = image.size
    buf = np.empty(width * height * 4, np.float32)
    image.pixels.foreach_get(buf)
    bpy.data.images.remove(image)
    return buf.reshape(height, width, 4)


def save_array(array, path):
    image = bpy.data.images.new("sheet", array.shape[1], array.shape[0], alpha=True)
    image.pixels.foreach_set(array.astype(np.float32).ravel())
    image.filepath_raw, image.file_format = path, "PNG"
    image.save()
    bpy.data.images.remove(image)


def stitch(paths, columns, path):
    tiles = [pixels(p) for p in paths]
    blank = np.zeros_like(tiles[0])
    blank[..., 3] = 1.0
    tiles += [blank] * (-len(tiles) % columns)
    rows = [np.concatenate(tiles[i : i + columns], axis=1) for i in range(0, len(tiles), columns)]
    save_array(np.concatenate(rows[::-1], axis=0), path)
