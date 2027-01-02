"""Cycles preview renders of the Tessarine scout buggy (CPU, denoised, warm low sun, sand ground, seat tint via TEAM mask).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/tessarine/tess_buggy_render.py -- <outdir> [samples] [only=name,name]
Outputs: hero_3q, contact_sheet, wear_sheet, pose_sheet, rts, rts_far in <outdir>. `rts` stands the Meridian scout buggy next to
it at wear 100 for the faction contrast check; that needs the Meridian maps, which are gitignored. Bake them first with
blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/meridian/scout_buggy_bake.py -- 100
The scene, camera and tiling helpers are harvester_render's; the seat tint exists only in this preview material.
"""

import os
import sys

import bpy
from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
MERIDIAN = os.path.normpath(os.path.join(HERE, "..", "meridian"))
for folder in (MERIDIAN, HERE):
    sys.path.insert(0, folder)
import harvester_render as scene_kit
import tess_buggy_states as states
from structure_kit import hinge_matrix

TESS_MAPS = os.path.join(HERE, "tess_buggy_maps")
MERIDIAN_MAPS = os.path.join(MERIDIAN, "scout_buggy_maps")
RIVAL_PREFIX = "rival_"
STATE_TAGS = {100: "wear100", 60: "wear60", 25: "wear25", 0: "wreck"}
SIDE_BY_SIDE = 0.85
MODEL_PREFIXES = ("scout_buggy_", "smoke_", "anchor_", RIVAL_PREFIX)


def load_entry(folder, entry, wear):
    namespace = {"__file__": os.path.join(folder, entry), "WEAR": wear, "BUILD": False}
    exec(open(namespace["__file__"]).read(), namespace)
    return namespace["build"](wear)


def dress(objs, maps, tag):
    scene_kit.MAPS = maps
    material = scene_kit.preview_material(tag)
    for obj in objs:
        obj.data.materials.clear()
        obj.data.materials.append(material)


def load_model(wear):
    objs = load_entry(HERE, "tess_buggy.py", wear)
    dress(objs, TESS_MAPS, f"wear{wear}")
    return objs


def add_rival():
    """The Meridian scout buggy at wear 100 beside the origin, its objects renamed so the Tessarine build does not purge them."""
    objs = load_entry(MERIDIAN, "scout_buggy.py", 100)
    dress(objs, MERIDIAN_MAPS, "wear100")
    for obj in bpy.data.objects:
        if obj.name.startswith(MODEL_PREFIXES[:3]):
            obj.name = RIVAL_PREFIX + obj.name
    for obj in bpy.data.objects:
        if obj.name.startswith(RIVAL_PREFIX) and obj.parent is None:
            obj.location.x += SIDE_BY_SIDE


def clear_model():
    for obj in list(bpy.data.objects):
        if obj.name.startswith(MODEL_PREFIXES):
            bpy.data.objects.remove(obj, do_unlink=True)


def pose(objs, name, matrix):
    obj = next(o for o in objs if o.name == f"scout_buggy_{name}")
    obj.matrix_basis = matrix @ obj.matrix_basis


def rotation_about(part, degrees, axis=None):
    pivot, hinge_axis = states.HINGES[part]
    return hinge_matrix(pivot, axis or hinge_axis, degrees, (0.0, 0.0, 0.0))


def recoil(metres):
    return Matrix.Translation((0.0, -metres, 0.0))


def pose_tile(wear, tag, edit):
    objs = load_model(wear)
    edit(objs)
    scene_kit.render(scene_kit.orbit(150, 40, 2.4, target=(0, 0, 0.25), fov=0.5), tag, 640, 480)
    clear_model()


def swing(part, degrees, axis=None):
    def edit(objs):
        pose(objs, part, rotation_about(part, degrees, axis))

    return edit


def aim_and_fire(objs):
    pose(objs, "gun", rotation_about("gun", 45, states.BEATS["gun_yaw"]["axis"]))
    pose(objs, "gun", recoil(states.BEATS["gun_recoil"]["travel"]))
    pose(objs, "visor", rotation_about("visor", states.BEATS["visor_flap"]["range"][1]))


def pose_sheet():
    flap_low, flap_high = states.BEATS["visor_flap"]["range"]
    yaw_low, yaw_high = states.BEATS["gun_yaw"]["range"]
    axis = states.BEATS["gun_yaw"]["axis"]
    tiles = {
        "_p_rest.png": swing("visor", 0.0),
        "_p_visor_up.png": swing("visor", flap_low),
        "_p_visor_down.png": swing("visor", flap_high),
        "_p_gun_left.png": swing("gun", yaw_low, axis),
        "_p_gun_right.png": swing("gun", yaw_high, axis),
        "_p_recoil.png": lambda objs: pose(objs, "gun", recoil(states.BEATS["gun_recoil"]["travel"])),
        "_p_all.png": aim_and_fire,
    }
    for tag, edit in tiles.items():
        pose_tile(100, tag, edit)
    scene_kit.tile_images(list(tiles), len(tiles), "pose_sheet.png")
    for tag in tiles:
        os.remove(os.path.join(scene_kit.OUT, tag))


def hero_and_contact():
    if scene_kit.want("hero"):
        scene_kit.render(scene_kit.orbit(150, 24, 3.0, target=(0, 0, 0.25)), "hero_3q.png", 1600, 1000, scene_kit.SAMPLES * 2)
    if scene_kit.want("contact"):
        views = {"front": (180, 12), "side": (90, 12), "rear": (0, 12), "three_quarter": (150, 28)}
        for tag, (az, el) in views.items():
            scene_kit.render(scene_kit.orbit(az, el, 3.0, target=(0, 0, 0.25), fov=0.5), f"_c_{tag}.png", 640, 640)
        names = [f"_c_{tag}.png" for tag in ("rear", "three_quarter", "front", "side")]
        scene_kit.tile_images(names, 2, "contact_sheet.png")
        for name in names:
            os.remove(os.path.join(scene_kit.OUT, name))


def rts_pair():
    clear_model()
    add_rival()
    load_model(100)
    for obj in bpy.data.objects:
        if obj.name.startswith("scout_buggy_") and obj.parent is None:
            obj.location.x -= SIDE_BY_SIDE
    scene_kit.rts("rts.png", 22.0)
    scene_kit.rts("rts_far.png", 48.0)
    clear_model()


def wear_sheet():
    sheet = []
    for wear, tag in STATE_TAGS.items():
        load_model(wear)
        scene_kit.render(scene_kit.orbit(150, 26, 2.6, target=(0, 0, 0.25), fov=0.5), f"wear_{tag}.png", 800, 800)
        sheet.append(f"wear_{tag}.png")
        clear_model()
    scene_kit.tile_images(sheet, 2, "wear_sheet.png")
    for name in sheet:
        os.remove(os.path.join(scene_kit.OUT, name))


def main():
    scene_kit.setup_scene()
    if scene_kit.want("hero") or scene_kit.want("contact"):
        load_model(100)
        hero_and_contact()
        clear_model()
    if scene_kit.want("wear"):
        wear_sheet()
    if scene_kit.want("pose"):
        pose_sheet()
    if scene_kit.want("rts"):
        rts_pair()
    print("RENDER_DONE")


if __name__ == "__main__":
    main()
