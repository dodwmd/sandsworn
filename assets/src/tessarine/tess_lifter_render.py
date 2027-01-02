"""Cycles preview renders of the Tessarine lifter (CPU, denoised, warm low sun, sand ground, seat tint via TEAM mask).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/tessarine/tess_lifter_render.py -- <outdir> [samples] [only=name,name]
Outputs: hero_3q, contact_sheet, wear_sheet, pose_sheet, rts, rts_far, rts_far_outline, rts_topdown in <outdir>. `rts` stands the
Meridian lifter next to it for the faction contrast check; that needs the Meridian maps, which are gitignored. Bake them first with
blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/meridian/lifter_bake.py -- 100
The scene, camera and tiling helpers are the Meridian lifter render's; the seat tint exists only in this preview material.
"""

import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
MERIDIAN = os.path.normpath(os.path.join(HERE, "..", "meridian"))
for folder in (MERIDIAN, HERE):
    sys.path.insert(0, folder)
import lifter_render as scene_kit
import tess_lifter_states as states
from structure_kit import hinge_matrix

TESS_MAPS = os.path.join(HERE, "tess_lifter_maps")
MERIDIAN_MAPS = os.path.join(MERIDIAN, "lifter_maps")
RIVAL_PREFIX = "rival_"
STATE_TAGS = {100: "wear100", 60: "wear60", 25: "wear25", 0: "wreck"}
SIDE_BY_SIDE = 1.0
FLY_ALTITUDE = 0.8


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
    objs = load_entry(HERE, "tess_lifter.py", wear)
    dress(objs, TESS_MAPS, f"wear{wear}")
    return objs


def add_rival():
    """The Meridian lifter at wear 100 beside the origin, its objects renamed so the Tessarine build does not purge them."""
    objs = load_entry(MERIDIAN, "lifter.py", 100)
    dress(objs, MERIDIAN_MAPS, "wear100")
    for obj in bpy.data.objects:
        if obj.name.startswith(("lifter_", "smoke_", "anchor_")):
            obj.name = RIVAL_PREFIX + obj.name
    for obj in bpy.data.objects:
        if obj.name.startswith(RIVAL_PREFIX) and obj.parent is None:
            obj.location.x += SIDE_BY_SIDE


def clear_model():
    for obj in list(bpy.data.objects):
        if obj.name.startswith(("lifter_", "smoke_", "anchor_", RIVAL_PREFIX)):
            bpy.data.objects.remove(obj, do_unlink=True)


def node(objs, name):
    return next(o for o in objs if o.name == f"lifter_{name}")


def spin(objs, degrees):
    for corner in states.CORNERS:
        rotor = node(objs, f"rotor_{corner}")
        rotor.rotation_euler.z += math.radians(degrees + 25.0 * states.CORNERS.index(corner))


def sway(objs, degrees):
    cradle = node(objs, "cradle")
    cradle.matrix_basis = hinge_matrix(states.CRADLE_PIVOT, states.BEATS["net_sway"]["axis"], degrees) @ cradle.matrix_basis


def lift(objs, altitude):
    for obj in objs:
        if obj.parent is None:
            obj.location.z += altitude


def pose_tile(tag, edit, altitude=0.0):
    objs = load_model(100)
    edit(objs)
    scene_kit.render(scene_kit.orbit(150, 34, 3.2, target=(0, 0, 0.3 + altitude), fov=0.5), tag, 640, 480)
    clear_model()


def pose_sheet():
    low, high = states.BEATS["net_sway"]["range"]
    tiles = {
        "_p_rest.png": lambda objs: None,
        "_p_spin_a.png": lambda objs: spin(objs, 40.0),
        "_p_spin_b.png": lambda objs: spin(objs, 80.0),
        "_p_sway_low.png": lambda objs: sway(objs, low),
        "_p_sway_high.png": lambda objs: sway(objs, high),
        "_p_flight.png": lambda objs: (lift(objs, FLY_ALTITUDE), spin(objs, 30.0), sway(objs, high / 2)),
    }
    for tag, edit in tiles.items():
        pose_tile(tag, edit, FLY_ALTITUDE if tag == "_p_flight.png" else 0.0)
    scene_kit.tile_images(list(tiles), 3, "pose_sheet.png")
    for tag in tiles:
        os.remove(os.path.join(scene_kit.OUT, tag))


def hero_and_contact(objs):
    if scene_kit.want("hero"):
        scene_kit.render(scene_kit.orbit(35, 26, 3.4, (0, 0, 0.25)), "hero_3q.png", 1600, 1000, scene_kit.SAMPLES * 2)
    if scene_kit.want("contact"):
        views = {"front": (180, 12), "side": (90, 12), "rear": (0, 12), "three_quarter": (35, 30), "top": (0, 80), "low_rear": (-35, 20)}
        for tag, (az, el) in views.items():
            scene_kit.render(scene_kit.orbit(az, el, 3.4, (0, 0, 0.25), fov=0.5), f"_c_{tag}.png", 640, 640)
        names = [f"_c_{tag}.png" for tag in views]
        scene_kit.tile_images(names, 3, "contact_sheet.png")
        for name in names:
            os.remove(os.path.join(scene_kit.OUT, name))


def black_override():
    mat = bpy.data.materials.new("outline_black")
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    emit, out = tree.nodes.new("ShaderNodeEmission"), tree.nodes.new("ShaderNodeOutputMaterial")
    emit.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
    tree.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def blacken_models():
    """Every model mesh takes the black material; the sand ground keeps its own, so the outline reads against it."""
    black = black_override()
    for obj in bpy.data.objects:
        if obj.type == "MESH" and obj.name != "ground":
            obj.data.materials.clear()
            obj.data.materials.append(black)


def rts_pair():
    clear_model()
    add_rival()
    load_model(100)
    for obj in bpy.data.objects:
        if obj.name.startswith("lifter_") and obj.parent is None:
            obj.location.x -= SIDE_BY_SIDE
    scene_kit.rts("rts.png", 22.0)
    scene_kit.rts("rts_far.png", 48.0)
    scene_kit.rts("rts_rot135.png", 22.0, 135)
    scene_kit.rts("rts_rot300_far.png", 48.0, 300)
    blacken_models()
    scene_kit.rts("rts_far_outline.png", 48.0)
    clear_model()


def topdown_crops():
    load_model(100)
    scene_kit.render(scene_kit.orbit(0, 89, 3.4, (0, 0, 0.25), fov=0.3), "rts_topdown.png", 800, 800)
    clear_model()


def wear_sheet():
    sheet = []
    for wear, tag in STATE_TAGS.items():
        load_model(wear)
        scene_kit.render(scene_kit.orbit(35, 30, 3.4, (0, 0, 0.25), fov=0.5), f"wear_{tag}.png", 800, 800)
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
    if scene_kit.want("topdown"):
        topdown_crops()
    print("RENDER_DONE")


if __name__ == "__main__":
    main()
