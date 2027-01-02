"""Cycles preview renders of the refinery (the studio is slab_works_render's: sky, sun, sand, seat tint via the TEAM mask).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python refinery_render.py -- <outdir> [samples] [only=name,name]
only picks from hero, contact, rts, pose, team, hp, wear (default all). Outputs in <outdir>:
  hero_3q (from the dock side) and hero_rear (the harvester on the dock), contact_sheet, rts (22 tiles, the factory beside it and a harvester on the dock for
  scale), rts_far, rts_zoom, pose_rest, pose_working, pose_sheet, team_mask_rts, hp_reference, wear_<state>, rts*_<state>,
  wear_sheet.
The TEAM share (pixels at the RTS camera, rear view and the mean of 8 azimuths per wear state) and the TEAM surface area share
are printed as TEAM_SHARE and TEAM_AREA lines. The harvester stands on anchor_dock, backed in under the gantry; the pose sheet lowers the head node
0.15 tile along Z. The harvester and the factory are the committed GLBs, imported as they ship.
"""

import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import refinery_geo as geo
import refinery_paint as paint
import refinery_states as layout
import slab_works_render as studio

MAPS = os.path.join(HERE, "refinery_maps")
PREFIX = "refinery_"
MODELS = os.path.join(HERE, "..", "..", "..", "public", "models", "meridian")
HARVESTER = os.path.join(MODELS, "units", "harvester.glb")
FACTORY = os.path.join(MODELS, "structures", "factory.glb")
HARVESTER_AT, HARVESTER_YAW = (*layout.DOCK_AT, layout.DOCK_Z), math.radians(layout.DOCK_YAW_DEGREES)
FACTORY_AT = (-4.6, 0.0, 0.0)
STATES = {100: "wear100", 60: "wear60", 25: "wear25", 0: "wreck"}
CENTRE = (-0.1, 0.0, 0.62)
RTS_SIZE = (720, 360)
RTS_TARGET = (-1.0, 0.0, 0.3)
POSE_TARGET = (0.8, 0.0, 0.6)


def load_model(wear):
    namespace = {"__file__": os.path.join(HERE, "refinery.py"), "WEAR": wear, "BUILD": False}
    exec(open(namespace["__file__"]).read(), namespace)
    objs = namespace["build"](wear)
    if studio.ONLY is not None and studio.ONLY <= {"team"}:
        return objs
    material = studio.preview_material(f"wear{wear}", maps=MAPS)
    for obj in objs:
        obj.data.materials.clear()
        obj.data.materials.append(material)
    return objs


def clear_model():
    for obj in list(bpy.data.objects):
        if obj.name.startswith((PREFIX, "smoke_", "anchor_", "hp_")):
            bpy.data.objects.remove(obj, do_unlink=True)


def model_objs():
    return [obj for obj in bpy.data.objects if obj.name.startswith(PREFIX) and obj.type == "MESH"]


def orbit(az, el, dist, target=CENTRE):
    return studio.orbit(az, el, dist, target)


def import_scenery(path, tag, at, yaw):
    """Import a shipped GLB as scenery (hidden until a view asks for it), under one root empty at `at` with a yaw about Z."""
    before = set(bpy.data.objects)
    units = bpy.context.scene.unit_settings
    tile_scale, units.scale_length = units.scale_length, 1.0
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path))
    units.scale_length = tile_scale
    root = bpy.data.objects.new(f"{tag}_root", None)
    bpy.context.scene.collection.objects.link(root)
    for obj in set(bpy.data.objects) - before - {root}:
        obj.name = f"{tag}_{obj.name}"
        if obj.type == "MESH":
            whiten_vertex_colour(obj.data)
        if obj.parent is None:
            obj.parent = root
    root.location, root.rotation_euler.z = Vector(at), yaw
    show(tag, False)


def whiten_vertex_colour(mesh):
    """The shipped COLOR_0 is a mask (R TEAM, G wear); as a base colour it would tint the scenery, so it is set to white."""
    for attribute in mesh.color_attributes:
        attribute.data.foreach_set("color", [1.0] * (4 * len(attribute.data)))


def show(tag, visible):
    for obj in bpy.data.objects:
        if obj.name.startswith(f"{tag}_"):
            obj.hide_render = not visible


def render_rts_scene():
    show("harvester", True)
    show("factory", True)
    w, h = RTS_SIZE
    for name, distance in (("rts.png", 22.0), ("rts_far.png", 48.0)):
        fov = 2 * math.atan(math.tan(studio.RTS_FOV / 2) * h / 1080)
        eye = Vector(RTS_TARGET) + studio.view_offset(0.0, math.degrees(studio.RTS_ELEV), distance)
        studio.render(studio.camera("cam", eye, RTS_TARGET, fov), name, w, h, max(48, studio.SAMPLES // 2))
    show("harvester", False)
    show("factory", False)


def render_rts_plain():
    studio.rts("rts_zoom.png", 9.0, 0.0, 640, 400)
    studio.rts("rts_rot135.png", 22.0, 135)


def render_hero():
    show("harvester", True)
    studio.render(orbit(60, 24, 7.5), "hero_3q.png", *studio.HERO_SIZE, studio.SAMPLES * 2)
    studio.render(orbit(235, 24, 7.5), "hero_rear.png", *studio.HERO_SIZE, studio.SAMPLES * 2)
    show("harvester", False)


def render_contact():
    names = []
    views = {"dock": (90, 12), "south": (0, 12), "north": (180, 12), "three_quarter": (35, 28)}
    for tag, (az, el) in views.items():
        studio.render(orbit(az, el, 7.5), f"_c_{tag}.png", studio.CONTACT_TILE, studio.CONTACT_TILE)
        names.append(f"_c_{tag}.png")
    studio.tile_images([names[3], names[0], names[1], names[2]], 2, "contact_sheet.png")
    for name in names:
        os.remove(os.path.join(studio.OUT, name))


def pose(working):
    """The head node lowers 0.15 tile along Z: a plain node move from rest."""
    obj = bpy.data.objects[PREFIX + "gantry_head"]
    if "rest_location" not in obj:
        obj["rest_location"] = tuple(obj.location)
    drop = Vector((0.0, 0.0, -layout.GANTRY_TRAVEL)) if working else Vector()
    obj.location = Vector(obj["rest_location"]) + drop
    bpy.context.view_layer.update()


def render_pose():
    show("harvester", True)
    names = {"front": [], "top": []}
    for label, working in (("rest", False), ("working", True)):
        pose(working)
        studio.render(orbit(335, 14, 7.0, target=POSE_TARGET), f"pose_{label}.png", *studio.POSE_TILE)
        studio.render(orbit(35, 30, 6.6, target=POSE_TARGET), f"pose_{label}_top.png", *studio.POSE_TILE)
        names["front"].append(f"pose_{label}.png")
        names["top"].append(f"pose_{label}_top.png")
    pose(False)
    show("harvester", False)
    studio.tile_images(names["front"] + names["top"], 2, "pose_sheet.png")


def render_hp_reference():
    material = paint.build_material(100, shaded=True, seat=studio.SEAT)
    parts, _ = geo.build(True, 100)
    for part in parts:
        mesh = bpy.data.meshes.new(f"hp_{part.name}")
        part.bm.to_mesh(mesh)
        obj = bpy.data.objects.new(f"hp_{part.name}", mesh)
        mesh.materials.append(material)
        bpy.context.scene.collection.objects.link(obj)
    studio.render(orbit(60, 24, 7.5), "hp_reference.png", *studio.HERO_SIZE, studio.SAMPLES * 2)
    clear_model()


def render_wear_state(tag):
    studio.rts(f"rts_{tag}.png", 22.0)
    studio.rts(f"rts_far_{tag}.png", 48.0)
    studio.render(orbit(60, 26, 7.5), f"wear_{tag}.png", studio.WEAR_TILE, studio.WEAR_TILE)
    studio.render(orbit(235, 26, 7.5), f"wear_rear_{tag}.png", studio.WEAR_TILE, studio.WEAR_TILE)


def render_dock_group():
    load_model(100)
    steps = {"hero": render_hero, "contact": render_contact, "rts": render_rts_scene, "pose": render_pose}
    for name, step in steps.items():
        if studio.want(name):
            step()
    if studio.want("rts"):
        render_rts_plain()
    clear_model()


def render_wear_states():
    sheet = []
    for wear, tag in STATES.items():
        if studio.ONLY is not None and not {"wear", "team", f"wear{wear}"} & studio.ONLY:
            continue
        load_model(wear)
        if studio.want("wear"):
            render_wear_state(tag)
            sheet.append(f"wear_{tag}.png")
        if studio.want("team"):
            studio.report_team(tag, model_objs(), "team_mask_rts.png" if wear == 100 else None)
        clear_model()
    if len(sheet) == len(STATES):
        studio.tile_images(sheet, 2, "wear_sheet.png")


def main():
    studio.setup_scene()
    import_scenery(HARVESTER, "harvester", HARVESTER_AT, HARVESTER_YAW)
    import_scenery(FACTORY, "factory", FACTORY_AT, 0.0)
    if any(studio.want(name) for name in ("hero", "contact", "rts", "pose")):
        render_dock_group()
    if studio.want("hp"):
        render_hp_reference()
    render_wear_states()
    print("RENDER_DONE")


if __name__ == "__main__":
    main()
