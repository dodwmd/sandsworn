"""Cycles preview renders of the yard (the studio is slab_works_render's: sky, sun, sand, seat tint via the TEAM mask).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python yard_render.py -- <outdir> [samples] [only=name,name]
only picks from hero, contact, rts, pose, team, hp, wear (default all). Outputs in <outdir>:
  hero_3q (from the entry side), hero_rear, contact_sheet, rts (22 tiles, the shipped factory and barracks beside it and the
  shipped infantry at the door for scale), rts_far (48 tiles), rts_zoom, pose_rest, pose_working, pose_sheet, team_mask_rts,
  hp_reference, wear_<state>, rts*_<state>, wear_sheet.
The TEAM share (pixels at the RTS camera, rear view and the mean of 8 azimuths per wear state) and the TEAM surface area share are
printed as TEAM_SHARE and TEAM_AREA lines. The pose sheet runs both door leaf nodes sideways into the wall wings and turns both cranes 20 degrees. The factory, the
barracks and the infantry are the committed GLBs, imported as they ship.
"""

import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import yard_geo as geo
import yard_paint as paint
import yard_states as layout
import slab_works_render as studio
import structure_render as render

MAPS = os.path.join(HERE, "yard_maps")
PREFIX = "yard_"
MODELS = os.path.join(HERE, "..", "..", "..", "public", "models", "meridian")
REFERENCES = {
    "ref_factory": ("structures/factory.glb", (3.6, 0.0, 0.0), 0.0),
    "ref_barracks": ("structures/barracks.glb", (-3.2, 0.0, 0.0), 0.0),
    "ref_infantry": ("units/infantry.glb", (0.0, -1.20, 0.10), math.pi),
}
STATES = {100: "wear100", 60: "wear60", 25: "wear25", 0: "wreck"}
CENTRE = (0.0, 0.0, 0.70)
RTS_SIZE = (640, 380)
RTS_TARGET = (0.2, -0.3, 0.3)


ENTRY = os.path.join(HERE, "yard.py")


def load_model(wear):
    return render.load_model(ENTRY, MAPS, wear)


def clear_model():
    render.clear_model(PREFIX)


def model_objs():
    return render.model_objs(PREFIX)


def orbit(az, el, dist, target=CENTRE):
    return studio.orbit(az, el, dist, target)


def render_rts_with_references():
    render.render_rts_with_references(RTS_SIZE, RTS_TARGET)


def render_rts_plain():
    studio.rts("rts_zoom.png", 9.0, 0.0, 640, 400)
    studio.rts("rts_rot135.png", 22.0, 135)


def render_hero():
    studio.render(orbit(-32, 24, 8.0), "hero_3q.png", *studio.HERO_SIZE, studio.SAMPLES * 2)
    studio.render(orbit(145, 24, 8.0), "hero_rear.png", *studio.HERO_SIZE, studio.SAMPLES * 2)


def pose(working):
    """Both door leaf nodes part sideways and both cranes turn; plain node moves from rest."""
    for name in layout.CRANES:
        obj = bpy.data.objects.get(PREFIX + name)
        if obj is not None:
            obj.rotation_euler.z = math.radians(layout.CRANE_SWING if working else 0.0)
    for name, delta in layout.DOOR_OPEN.items():
        obj = bpy.data.objects[PREFIX + name]
        if "rest_location" not in obj:
            obj["rest_location"] = tuple(obj.location)
        obj.location = Vector(obj["rest_location"]) + (Vector(delta) if working else Vector())
    bpy.context.view_layer.update()


def render_pose():
    names = {"front": [], "top": []}
    for label, working in (("rest", False), ("working", True)):
        pose(working)
        studio.render(orbit(-12, 10, 5.2, target=(0.0, -0.4, 0.6)), f"pose_{label}.png", *studio.POSE_TILE)
        studio.render(orbit(-30, 38, 6.5, target=(0.0, 0.0, 0.9)), f"pose_{label}_top.png", *studio.POSE_TILE)
        names["front"].append(f"pose_{label}.png")
        names["top"].append(f"pose_{label}_top.png")
    pose(False)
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
    studio.render(orbit(-32, 24, 8.0), "hp_reference.png", *studio.HERO_SIZE, studio.SAMPLES * 2)
    clear_model()


def render_wear_state(tag):
    studio.rts(f"rts_{tag}.png", 22.0)
    studio.rts(f"rts_far_{tag}.png", 48.0)
    studio.render(orbit(-32, 26, 8.0), f"wear_{tag}.png", studio.WEAR_TILE, studio.WEAR_TILE)
    studio.render(orbit(150, 26, 8.0), f"wear_rear_{tag}.png", studio.WEAR_TILE, studio.WEAR_TILE)


def render_entry_group():
    load_model(100)
    steps = {"hero": render_hero, "contact": studio.render_contact, "rts": render_rts_with_references, "pose": render_pose}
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
    render.import_references(MODELS, REFERENCES)
    if any(studio.want(name) for name in ("hero", "contact", "rts", "pose")):
        render_entry_group()
    if studio.want("hp"):
        render_hp_reference()
    render_wear_states()
    print("RENDER_DONE")


if __name__ == "__main__":
    main()
