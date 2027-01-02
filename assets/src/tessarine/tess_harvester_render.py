"""Cycles preview renders of the Tessarine harvester (CPU, denoised, warm low sun, sand ground, seat tint via TEAM mask).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/tessarine/tess_harvester_render.py -- <outdir> [samples] [only=name,name]
Outputs: hero_3q, contact_sheet, wear_sheet, pose_sheet, rts, rts_far in <outdir>. `rts` stands the Meridian harvester next to
it at wear 100 for the faction contrast check; that needs the Meridian maps, which are gitignored. Bake them first with
blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/meridian/harvester_bake.py -- 100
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
import tess_harvester_states as states
from structure_kit import hinge_matrix

TESS_MAPS = os.path.join(HERE, "tess_harvester_maps")
MERIDIAN_MAPS = os.path.join(MERIDIAN, "harvester_maps")
RIVAL_PREFIX = "rival_"
STATE_TAGS = {100: "wear100", 60: "wear60", 25: "wear25", 0: "wreck"}
SIDE_BY_SIDE = 0.95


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
    objs = load_entry(HERE, "tess_harvester.py", wear)
    dress(objs, TESS_MAPS, f"wear{wear}")
    return objs


def add_rival():
    """The Meridian harvester at wear 100 beside the origin, its objects renamed so the Tessarine build does not purge them."""
    objs = load_entry(MERIDIAN, "harvester.py", 100)
    dress(objs, MERIDIAN_MAPS, "wear100")
    scene_kit.set_load(objs, 100)
    for obj in bpy.data.objects:
        if obj.name.startswith("harvester_") or obj.name.startswith(("smoke_", "anchor_")):
            obj.name = RIVAL_PREFIX + obj.name
    for obj in bpy.data.objects:
        if obj.name.startswith(RIVAL_PREFIX) and obj.parent is None:
            obj.location.x += SIDE_BY_SIDE


def clear_model():
    for obj in list(bpy.data.objects):
        if obj.name.startswith(("harvester_", "smoke_", "anchor_", RIVAL_PREFIX)):
            bpy.data.objects.remove(obj, do_unlink=True)


def pose(objs, name, matrix):
    obj = next(o for o in objs if o.name == f"harvester_{name}")
    obj.matrix_basis = matrix @ obj.matrix_basis


def rotation_about(part, degrees):
    pivot, axis = states.HINGES[part]
    return hinge_matrix(pivot, axis, degrees, (0.0, 0.0, 0.0))


def rise(metres):
    return Matrix.Translation((0.0, 0.0, metres))


def show_load(objs, stage):
    scene_kit.set_load(objs, stage)


def pose_tile(wear, tag, edit):
    objs = load_model(wear)
    edit(objs)
    scene_kit.render(scene_kit.orbit(150, 46, 3.0, fov=0.5), tag, 640, 480)
    clear_model()


def sling_step(step):
    def edit(objs):
        show_load(objs, (0, 50, 100)[step])
        pose(objs, "sling", rise(states.BEATS["sling_rise"]["per_step"] * step))

    return edit


def swing(part, degrees):
    def edit(objs):
        show_load(objs, 100)
        pose(objs, part, rotation_about(part, degrees))

    return edit


def combined(objs):
    swing("header", states.BEATS["header_shudder"]["range"][1])(objs)
    swing("cab_shade", states.BEATS["shade_swing"]["range"][0])(objs)
    sling_step(2)(objs)


def pose_sheet():
    header_low, header_high = states.BEATS["header_shudder"]["range"]
    shade_low, _ = states.BEATS["shade_swing"]["range"]
    tiles = {
        "_p_rest.png": swing("header", 0.0),
        "_p_header_up.png": swing("header", header_low),
        "_p_header_down.png": swing("header", header_high),
        "_p_shade_lift.png": swing("cab_shade", shade_low),
        "_p_sling_empty.png": sling_step(0),
        "_p_sling_half.png": sling_step(1),
        "_p_sling_full.png": sling_step(2),
        "_p_all.png": combined,
    }
    for tag, edit in tiles.items():
        pose_tile(100, tag, edit)
    scene_kit.tile_images(list(tiles), 4, "pose_sheet.png")
    for tag in tiles:
        os.remove(os.path.join(scene_kit.OUT, tag))


def hero_and_contact(objs):
    scene_kit.set_load(objs, 100)
    if scene_kit.want("hero"):
        scene_kit.render(scene_kit.orbit(150, 24, 3.6), "hero_3q.png", 1600, 1000, scene_kit.SAMPLES * 2)
    if scene_kit.want("contact"):
        views = {"front": (180, 12), "side": (90, 12), "rear": (0, 12), "three_quarter": (150, 28)}
        for tag, (az, el) in views.items():
            scene_kit.render(scene_kit.orbit(az, el, 3.6, fov=0.5), f"_c_{tag}.png", 640, 640)
        names = [f"_c_{tag}.png" for tag in ("rear", "three_quarter", "front", "side")]
        scene_kit.tile_images(names, 2, "contact_sheet.png")
        for name in names:
            os.remove(os.path.join(scene_kit.OUT, name))


def rts_pair():
    clear_model()
    add_rival()
    objs = load_model(100)
    scene_kit.set_load(objs, 100)
    shift = -SIDE_BY_SIDE
    for obj in bpy.data.objects:
        if obj.name.startswith("harvester_") and obj.parent is None:
            obj.location.x += shift
    scene_kit.rts("rts.png", 22.0)
    scene_kit.rts("rts_far.png", 48.0)
    clear_model()


def wear_sheet():
    sheet = []
    for wear, tag in STATE_TAGS.items():
        objs = load_model(wear)
        scene_kit.set_load(objs, 100 if wear else 0)
        scene_kit.render(scene_kit.orbit(150, 26, 3.4, fov=0.5), f"wear_{tag}.png", 800, 800)
        sheet.append(f"wear_{tag}.png")
        clear_model()
    scene_kit.tile_images(sheet, 2, "wear_sheet.png")
    for name in sheet:
        os.remove(os.path.join(scene_kit.OUT, name))


def main():
    scene_kit.setup_scene()
    if scene_kit.want("hero") or scene_kit.want("contact"):
        objs = load_model(100)
        hero_and_contact(objs)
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
