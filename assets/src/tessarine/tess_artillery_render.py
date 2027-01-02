"""Cycles preview renders of the Tessarine artillery (CPU, denoised, warm low sun, sand ground, seat tint via TEAM mask).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/tessarine/tess_artillery_render.py -- <outdir> [samples] [only=name,name]
Outputs: hero_3q, contact_sheet, wear_sheet, pose_sheet, rts, rts_far, rts_far_outline in <outdir> (only=azimuths adds
rts_azimuths_near and rts_azimuths_far: the pair at the game camera's 30 degrees over 8 azimuths, at 22 and 48 tiles).
`rts` stands the Meridian artillery next to it at wear 100 for the faction contrast check; that needs the Meridian maps, which are
gitignored. Bake them first with
blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/meridian/artillery_bake.py -- 100
`rts_far_outline` is rts_far with both artillery pieces filled black. The scene, camera and tiling helpers are harvester_render's; the seat
tint exists only in this preview material. The maps folder is passed to `preview_material` inside the map prefix (an absolute prefix
replaces the module's own folder in os.path.join), so no harvester_render global is rebound.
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
import tess_artillery_states as states
from structure_kit import hinge_matrix

TESS_MAPS = os.path.join(HERE, "tess_artillery_maps")
MERIDIAN_MAPS = os.path.join(MERIDIAN, "artillery_maps")
RIVAL_PREFIX = "rival_"
STATE_TAGS = {100: "wear100", 60: "wear60", 25: "wear25", 0: "wreck"}
HALF_SPACING = 0.65
AZIMUTHS = tuple(range(0, 360, 45))
MODEL_PREFIXES = ("artillery", "smoke_", "anchor_", RIVAL_PREFIX)


def load_entry(folder, entry, wear):
    namespace = {"__file__": os.path.join(folder, entry), "WEAR": wear, "BUILD": False}
    exec(open(namespace["__file__"]).read(), namespace)
    return namespace["build"](wear)


def dress(objs, maps, tag):
    material = scene_kit.preview_material(os.path.join(maps, tag))
    for obj in objs:
        obj.data.materials.clear()
        obj.data.materials.append(material)


def load_model(wear):
    objs = load_entry(HERE, "tess_artillery.py", wear)
    dress(objs, TESS_MAPS, f"wear{wear}")
    return objs


def add_rival():
    """The Meridian artillery at wear 100, its objects renamed so the Tessarine build does not purge them."""
    objs = load_entry(MERIDIAN, "artillery.py", 100)
    dress(objs, MERIDIAN_MAPS, "wear100")
    for obj in bpy.data.objects:
        if obj.name.startswith(("artillery", "smoke_", "anchor_")):
            obj.name = RIVAL_PREFIX + obj.name


def place(prefixes, x):
    for obj in bpy.data.objects:
        if obj.name.startswith(prefixes) and obj.parent is None:
            obj.location.x += x


def clear_model():
    for obj in list(bpy.data.objects):
        if obj.name.startswith(MODEL_PREFIXES + ("hp_",)):
            bpy.data.objects.remove(obj, do_unlink=True)


def pose(objs, name, matrix):
    obj = next(o for o in objs if o.name == f"artillery_{name}")
    obj.matrix_basis = matrix @ obj.matrix_basis


def recoil(objs):
    pose(objs, "barrel", Matrix.Translation((0.0, -states.BEATS["recoil"]["distance"], 0.0)))


def hinge(objs, name, degrees):
    pivot, axis = states.HINGES[name]
    pose(objs, name, hinge_matrix(pivot, axis, degrees, (0.0, 0.0, 0.0)))


def elevate(objs):
    hinge(objs, "cradle", states.BEATS["elevation"]["range"][1])


def swing(objs):
    hinge(objs, "apron", states.BEATS["apron_swing"]["range"][1])


def fire(objs):
    elevate(objs)
    recoil(objs)


def pose_tile(tag, edit):
    objs = load_model(100)
    edit(objs)
    scene_kit.render(scene_kit.orbit(150, 30, 3.4, target=(0, 0.1, 0.3), fov=0.5), tag, 640, 480)
    clear_model()


def pose_sheet():
    tiles = {"_p_rest.png": lambda objs: None, "_p_fire.png": fire, "_p_swing.png": swing, "_p_elevate.png": elevate}
    for tag, edit in tiles.items():
        pose_tile(tag, edit)
    scene_kit.tile_images(list(tiles), 2, "pose_sheet.png")
    for tag in tiles:
        os.remove(os.path.join(scene_kit.OUT, tag))


def hero_and_contact():
    load_model(100)
    if scene_kit.want("hero"):
        scene_kit.render(scene_kit.orbit(150, 24, 4.0, target=(0, 0.2, 0.3)), "hero_3q.png", 1600, 1000, scene_kit.SAMPLES * 2)
    if scene_kit.want("contact"):
        views = {"front": (180, 12), "side": (90, 12), "rear": (0, 12), "three_quarter": (150, 28)}
        for tag, (az, el) in views.items():
            scene_kit.render(scene_kit.orbit(az, el, 4.0, target=(0, 0.2, 0.3), fov=0.5), f"_c_{tag}.png", 640, 640)
        names = [f"_c_{tag}.png" for tag in ("rear", "three_quarter", "front", "side")]
        scene_kit.tile_images(names, 2, "contact_sheet.png")
        for name in names:
            os.remove(os.path.join(scene_kit.OUT, name))
    clear_model()


def stand_pair():
    add_rival()
    load_model(100)
    place(RIVAL_PREFIX, HALF_SPACING)
    place("artillery", -HALF_SPACING)


def fill_black():
    black = bpy.data.materials.new("outline_black")
    black.use_nodes = True
    black.node_tree.nodes.clear()
    emission = black.node_tree.nodes.new("ShaderNodeEmission")
    emission.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
    out = black.node_tree.nodes.new("ShaderNodeOutputMaterial")
    black.node_tree.links.new(emission.outputs["Emission"], out.inputs["Surface"])
    for obj in bpy.data.objects:
        if obj.type == "MESH" and obj.name.startswith(("artillery", RIVAL_PREFIX)):
            obj.data.materials.clear()
            obj.data.materials.append(black)


def rts_pair():
    stand_pair()
    scene_kit.rts("rts.png", 22.0)
    scene_kit.rts("rts_far.png", 48.0)
    fill_black()
    scene_kit.rts("rts_far_outline.png", 48.0)
    clear_model()


def rts_azimuths():
    stand_pair()
    for distance, tag in ((22.0, "near"), (48.0, "far")):
        names = [f"_a_{tag}_{az}.png" for az in AZIMUTHS]
        for az, name in zip(AZIMUTHS, names):
            scene_kit.rts(name, distance, az)
        scene_kit.tile_images(names, 2, f"rts_azimuths_{tag}.png")
        for name in names:
            os.remove(os.path.join(scene_kit.OUT, name))
    clear_model()


def wear_sheet():
    sheet = []
    for wear, tag in STATE_TAGS.items():
        load_model(wear)
        scene_kit.render(scene_kit.orbit(150, 26, 3.8, target=(0, 0.2, 0.3), fov=0.5), f"wear_{tag}.png", 800, 800)
        sheet.append(f"wear_{tag}.png")
        clear_model()
    scene_kit.tile_images(sheet, 2, "wear_sheet.png")
    for name in sheet:
        os.remove(os.path.join(scene_kit.OUT, name))


def main():
    scene_kit.setup_scene()
    if scene_kit.want("hero") or scene_kit.want("contact"):
        hero_and_contact()
    if scene_kit.want("wear"):
        wear_sheet()
    if scene_kit.want("pose"):
        pose_sheet()
    if scene_kit.want("rts"):
        rts_pair()
    if scene_kit.ONLY is not None and "azimuths" in scene_kit.ONLY:
        rts_azimuths()
    print("RENDER_DONE")


if __name__ == "__main__":
    main()
