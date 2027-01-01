"""Cycles preview renders of the boulder (CPU, denoised, warm low sun) from the game model entry and the clip JSON.

blender -b --factory-startup --threads 6 --python-exit-code 1 --python boulder_render.py -- <outdir> [samples] [only=name,name]
only picks from hero, contact, state, rts, sequence (default all). Curated outputs in <outdir>:
  hero_3q (intact on a rock tile), contact_sheet (front, side, rear, 3/4 of the intact boulder), state_sheet (intact,
  cracked, destruction at its start pose and at four beats), rts (22 tiles, 1080p density: sand, a rock corridor with
  chasm mock on both sides, three boulders and a 0.9 tile stand-in for infantry), destruction_sequence (the 12 clip frames
  from public/models/world/props/boulder-destruction-anim.json on a rock tile).
The blast, chip and dust particles of chapter 01 1c.5 are not part of the model; the sequence shows the chunks only.
"""

import json
import os
import sys

import bmesh
import bpy
from mathutils import Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = os.path.abspath(args[0])
SAMPLES = int(args[1]) if len(args) > 1 else 64
ONLY = set(args[2].split("=")[1].split(",")) if len(args) > 2 and args[2].startswith("only=") else None
os.makedirs(OUT, exist_ok=True)

import boulder_scene as scene

CLIP = os.path.join(HERE, "..", "..", "..", "public", "models", "world", "props", "boulder-destruction-anim.json")
INTACT, CRACKED, DESTRUCTION = 100, 60, 0
ENTRY = {"__file__": os.path.join(HERE, "boulder.py"), "BUILD": False}
exec(open(ENTRY["__file__"]).read(), ENTRY)
CENTRE = (0.0, 0.0, 0.5)
BEAT_TIMES = (0.0, 0.3, 0.5, 1.0)
ANGLES = {"front": (0, 14), "side": (90, 14), "rear": (180, 14), "three_quarter": (35, 26)}


def wanted(name):
    return ONLY is None or name in ONLY


def reset():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    scene.configure(SAMPLES)
    scene.add_lighting()


def place(wear, offset=(0.0, 0.0)):
    """Build a state and keep copies of its parts (with their world matrices) at `offset`; returns them by node name."""
    parts = ENTRY["build"](wear)
    copies = {}
    for obj in parts:
        copy = bpy.data.objects.new("view_" + obj.name, obj.data)
        copy.rotation_mode = "QUATERNION"
        copy.matrix_world = obj.matrix_world.copy()
        copy.location += Vector((*offset, 0.0))
        bpy.context.scene.collection.objects.link(copy)
        copies[obj.name] = copy
    for obj in list(bpy.data.collections["boulder_model"].objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.collections.remove(bpy.data.collections["boulder_model"])
    return copies


def blender_vector(gltf):
    return Vector((gltf[0], -gltf[2], gltf[1]))


def blender_quaternion(gltf):
    x, y, z, w = gltf
    return Quaternion((w, x, -z, y))


def pose(chunks, rest, frame_index, clip):
    block = clip["destruction"]
    for name, obj in chunks.items():
        obj.location = rest[name] + blender_vector(block["translation"][name][frame_index])
        obj.rotation_quaternion = blender_quaternion(block["rotation"][name][frame_index])
        obj.scale = (block["scale"][name][frame_index][0],) * 3


def path_of(name):
    return os.path.join(OUT, name + ".png")


def panel(centre, label, azimuth=35, elevation=26, size=400, radius=0.95):
    path = path_of("_" + label)
    scene.render(scene.orbit_camera(centre, radius, azimuth, elevation), path, size, size)
    return path


def hero():
    scene.add_ground([], scene.tile_block(-9, 9, -9, 9), [])
    place(INTACT)
    scene.render(scene.orbit_camera(CENTRE, 0.85, 35, 24), path_of("hero_3q"), 800, 800)


def contact():
    scene.add_ground([], scene.tile_block(-9, 9, -9, 9), [])
    place(INTACT)
    paths = [panel(CENTRE, f"contact_{name}", az, el) for name, (az, el) in ANGLES.items()]
    scene.stitch(paths, 2, path_of("contact_sheet"))
    cleanup(paths)


def cleanup(paths):
    for path in paths:
        os.remove(path)


def state_sheet():
    clip = json.load(open(CLIP))
    place(INTACT, (-50.0, 0.0))
    place(CRACKED)
    chunks = place(DESTRUCTION, (50.0, 0.0))
    scene.add_ground([], sum((scene.tile_block(x - 9, x + 9, -9, 9) for x in (-50, 0, 50)), []), [])
    rest = {name: obj.location.copy() for name, obj in chunks.items()}
    paths = [panel((-50.0, 0, 0.5), "intact"), panel((0.0, 0, 0.5), "cracked")]
    for time in BEAT_TIMES:
        pose(chunks, rest, nearest_frame(clip, time), clip)
        paths.append(panel((50.0, 0, 0.5), f"beat_{time}", radius=1.2))
    scene.stitch(paths, 3, path_of("state_sheet"))
    cleanup(paths)


def nearest_frame(clip, time):
    times = clip["destruction"]["times"]
    return min(range(len(times)), key=lambda k: abs(times[k] - time))


def sequence():
    clip = json.load(open(CLIP))
    scene.add_ground([], scene.tile_block(-9, 9, -9, 9), [])
    chunks = place(DESTRUCTION)
    rest = {name: obj.location.copy() for name, obj in chunks.items()}
    paths = []
    for k in range(clip["destruction"]["frames"]):
        pose(chunks, rest, k, clip)
        path = path_of(f"_frame_{k:02d}")
        scene.render(scene.rts_camera((0, -0.2, 0.2), 7.5, 540), path, 400, 400)
        paths.append(path)
    scene.stitch(paths, 6, path_of("destruction_sequence"))
    cleanup(paths)


def rts():
    corridor = scene.tile_block(-8, 8, 0, 0)
    chasm = scene.tile_block(-8, 8, 1, 2) + scene.tile_block(-8, 8, -2, -1)
    sand = (scene.tile_block(-16, 16, 3, 26) + scene.tile_block(-16, 16, -12, -3)
            + scene.tile_block(-16, -9, -2, 2) + scene.tile_block(9, 16, -2, 2))
    scene.add_ground(sand, corridor, chasm)
    for wear, x in ((INTACT, -1), (CRACKED, 0), (INTACT, 1)):
        place(wear, (float(x), 0.0))
    stand_in = bpy.data.objects.new("infantry_stand_in", bpy.data.meshes.new("stand_in"))
    bpy.context.scene.collection.objects.link(stand_in)
    build_stand_in(stand_in, (-3.0, 0.0))
    scene.render(scene.rts_camera((0, 0, 0.3), 22.0, 540), path_of("rts"), 960, 540)


def build_stand_in(obj, position):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(0.3, 0.2, 0.9), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(position[0], position[1], 0.45), verts=bm.verts)
    bm.to_mesh(obj.data)
    bm.free()
    material = bpy.data.materials.new("stand_in")
    material.use_nodes = True
    next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (0.05, 0.2, 0.6, 1.0)
    obj.data.materials.append(material)


def main():
    for name, make in (("hero", hero), ("contact", contact), ("state", state_sheet), ("rts", rts), ("sequence", sequence)):
        if wanted(name):
            reset()
            make()
    print(f"RENDER_DONE outdir={OUT}")


main()
