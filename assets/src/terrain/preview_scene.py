"""Blender scene of the terrain preview: flat ground, chasm pieces placed from the GLB, the glint field, boulders and the camera.

Chasm pieces go through chasm_assemble and chasm_scene, so the placement contract (rotation only, world-position sampling)
is the one the merged review renders use. Boulders are the committed GLBs imported as they are; the destruction clip is
applied to the chunk nodes as its JSON describes.
"""

import json
import math

import bpy
from mathutils import Quaternion, Vector

import chasm_assemble
import chasm_scene as scene_kit
import pngio
import preview_level as level
import preview_materials as materials

RTS_PX_PER_TILE = 58.0
OVERVIEW_PX_PER_TILE = 40.0
FAR_PX_PER_TILE = 27.0
FARTHEST_PX_PER_TILE = 12.0
REFERENCE_HEIGHT = 1080
REFERENCE_DISTANCE = 22.0
PATCH_CENTRE = tuple(origin + level.PATCH_SIZE / 2 for origin in level.PATCH_ORIGIN)


def ground_tiles(cells):
    kinds = [kind for kind in cells.values() if kind in level.GROUND_TEXTURES]
    by_name = materials.cached_materials(kinds)
    names = list(by_name)
    faces, ids = [], []
    for (x, y), kind in sorted(cells.items()):
        if kind in by_name:
            faces += scene_kit.ground_quad(x, y)
            ids += [names.index(kind)] * 2
    return scene_kit.mesh_object("ground", faces, ids, list(by_name.values()))


def chasm_pieces(cells):
    tile_map = chasm_assemble.TileMap(["."])
    tile_map.cells = dict(cells)
    assembled, placements = chasm_assemble.assemble(tile_map, chasm_assemble.glb_nodes(level.CHASM_GLB))
    tagged = [(face, kind if kind in level.GROUND_TEXTURES else level.SAND) for face, kind in assembled]
    by_name = materials.cached_materials(kind for _, kind in tagged)
    names = list(by_name)
    slots = [scene_kit.chasm_material(level.TEXTURE_DIR), *by_name.values()]
    ids = scene_kit.material_ids(tagged, names)
    scene_kit.mesh_object("chasm", [face for face, _ in tagged], ids, slots)
    return placements


def glint_plane(image_path):
    left, bottom, width, height = level.GLINT_FIELD
    x0, y0 = level.PATCH_ORIGIN[0] + left, level.PATCH_ORIGIN[1] + bottom
    mesh = bpy.data.meshes.new("glint")
    mesh.from_pydata([(x0, y0, 0.0), (x0 + width, y0, 0.0), (x0 + width, y0 + height, 0.0), (x0, y0 + height, 0.0)], [], [(0, 1, 2, 3)])
    mesh.uv_layers.new(name="UV").data.foreach_set("uv", [0, 0, 1, 0, 1, 1, 0, 1])
    mesh.materials.append(materials.image_material("glint-field", image_path))
    bpy.context.scene.collection.objects.link(bpy.data.objects.new("glint", mesh))


def write_glint_image(image, path):
    pngio.write_png(path, image)
    return path


def drop_vertex_colour_tint(obj):
    """The importer multiplies the albedo by COLOR_0, which the game reads as team zone and wear data (R 0, G wear), not as a tint."""
    for slot in obj.material_slots:
        nodes = slot.material.node_tree.nodes
        for mix in (node for node in nodes if node.type == "MIX" and any(link.from_node.type == "VERTEX_COLOR" for link in node.inputs[7].links)):
            mix.inputs[0].default_value = 0.0


def import_glb(path):
    """Import a GLB and return its objects."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    imported = [obj for obj in bpy.data.objects if obj not in before]
    for obj in imported:
        drop_vertex_colour_tint(obj)
    return imported


def place_prop(state, tile):
    """The GLB of a boulder state, its root nodes parented to an empty at the tile centre."""
    imported = import_glb(level.BOULDER_GLBS[state])
    anchor = bpy.data.objects.new(f"{state}_{tile[0]}_{tile[1]}", None)
    anchor.location = (tile[0] + 0.5, tile[1] + 0.5, 0.0)
    bpy.context.scene.collection.objects.link(anchor)
    for obj in imported:
        if obj.parent is None:
            obj.parent = anchor
    return anchor, imported


def place_boulders():
    for tile, state in level.boulders():
        place_prop(state, tile)


def blender_vector(gltf):
    return Vector((gltf[0], -gltf[2], gltf[1]))


def blender_scale(gltf):
    return Vector((gltf[0], gltf[2], gltf[1]))


def blender_quaternion(gltf):
    x, y, z, w = gltf
    return Quaternion((w, x, -z, y))


class DestructionDemo:
    """Rock pad off the map with a standing cracked boulder and the destruction chunks; only shown for the beat panels."""

    def __init__(self):
        self.tile = level.DEMO_TILE
        with open(level.CLIP_JSON) as clip_file:
            self.clip = json.load(clip_file)["clips"]["destruction"]
        self.pad = self.rock_pad()
        self.intact, self.intact_objects = place_prop("intact", self.tile)
        self.cracked, self.cracked_objects = place_prop("cracked", self.tile)
        self.chunks_anchor, chunk_objects = place_prop("destruction", self.tile)
        self.chunks = {obj.name.split(".")[0]: obj for obj in chunk_objects if obj.name.startswith("boulder_chunk")}
        self.rest = {name: (obj.location.copy(), obj.rotation_quaternion.copy(), obj.scale.copy()) for name, obj in self.chunks.items()}
        self.groups = [self.intact_objects, self.cracked_objects, list(self.chunks.values())]
        self.show(None)

    def rock_pad(self):
        cells = {(self.tile[0] + dx, self.tile[1] + dy): level.BEDROCK for dx in range(-3, 4) for dy in range(-3, 4)}
        faces, ids = [], []
        for (x, y) in sorted(cells):
            faces += scene_kit.ground_quad(x, y)
            ids += [0, 0]
        return scene_kit.mesh_object("demo_pad", faces, ids, [materials.ground_material(level.BEDROCK)])

    def show(self, which):
        """which is None, 'intact', 'cracked' or 'chunks'."""
        for group, name in zip(self.groups, ("intact", "cracked", "chunks"), strict=True):
            for obj in group:
                obj.hide_render = name != which

    def pose(self, time):
        frame = min(range(len(self.clip["times"])), key=lambda k: abs(self.clip["times"][k] - time))
        for name, obj in self.chunks.items():
            rest_location, rest_rotation, rest_scale = self.rest[name]
            obj.location = rest_location + rest_rotation @ blender_vector(self.clip["translation"][name][frame])
            obj.rotation_quaternion = rest_rotation @ blender_quaternion(self.clip["rotation"][name][frame])
            obj.scale = rest_scale * blender_scale(self.clip["scale"][name][frame])


def crop_fov(height):
    return 2 * math.atan(math.tan(scene_kit.CAMERA_FOV / 2) * height / REFERENCE_HEIGHT)


def frame_camera(scene, centre, azimuth, px_per_tile, height):
    """The game camera (30 degrees above the horizon, vertical fov 0.8 at 1080 px) cropped to `height` px at `px_per_tile`.

    px_per_tile is the tile size in the reference 1080 px frame; the distance keeps that scale while the crop follows `height`."""
    distance = REFERENCE_DISTANCE * RTS_PX_PER_TILE / px_per_tile
    scene_kit.add_camera(scene, centre, distance, azimuth)
    scene.camera.data.angle = crop_fov(height)
    scene.camera.data.clip_end = 400.0


def remove_camera(scene):
    if scene.camera:
        bpy.data.objects.remove(scene.camera, do_unlink=True)
        scene.camera = None


def build_level(samples, glint_image_path, cells):
    scene = scene_kit.configure_scene(1600, 900, samples)
    ground_tiles(cells)
    chasm_pieces(cells)
    glint_plane(glint_image_path)
    place_boulders()
    scene_kit.add_sun(scene)
    return scene
