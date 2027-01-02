"""Cycles preview renders of the emplacement (the studio is slab_works_render's: sky, sun, sand, seat tint via the TEAM mask).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python emplacement_render.py -- <outdir> [samples] [only=name,name]
only picks from hero, contact, rts, pose, team, hp, wear (default all). Outputs in <outdir>:
  hero_3q, hero_rear, contact_sheet, rts (22 tiles, the shipped barracks beside it and the shipped infantry for scale), rts_far
  (48 tiles), rts_zoom, rts_rot135, pose_rest, pose_high, pose_low, pose_sheet, team_mask_rts, hp_reference, wear_<state>,
  rts*_<state>, wear_sheet.
The TEAM share (pixels at the RTS camera, rear view and the mean of 8 azimuths per wear state) and the TEAM surface area share are
printed as TEAM_SHARE and TEAM_AREA lines. The pose sheet turns the turret and the barrel about the collar axis, tilts the barrel about the trunnion and recoils it
along its own axis (plain moves from rest).
"""

import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import emplacement_geo as geo
import emplacement_paint as paint
import emplacement_states as layout
import slab_works_render as studio
import structure_render as render

MAPS = os.path.join(HERE, "emplacement_maps")
ENTRY = os.path.join(HERE, "emplacement.py")
PREFIX = "emplacement_"
MODELS = os.path.join(HERE, "..", "..", "..", "public", "models", "meridian")
REFERENCES = {
    "ref_barracks": ("structures/barracks.glb", (-2.6, 0.2, 0.0), 0.0),
    "ref_infantry": ("units/infantry.glb", (0.85, -0.55, 0.0), math.pi),
}
STATES = {100: "wear100", 60: "wear60", 25: "wear25", 0: "wreck"}
CENTRE = (0.0, 0.0, 0.65)
RTS_SIZE = (640, 380)
RTS_TARGET = (-0.3, -0.2, 0.2)
HERO_DISTANCE, WEAR_DISTANCE = 4.6, 4.6
POSES = {"rest": (0.0, 0.0, 0.0), "high": (90.0, layout.ELEVATION[1], layout.RECOIL), "low": (200.0, layout.ELEVATION[0], 0.0)}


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
    studio.render(orbit(145, 24, HERO_DISTANCE), "hero_3q.png", *studio.HERO_SIZE, studio.SAMPLES * 2)
    studio.render(orbit(-32, 24, HERO_DISTANCE), "hero_rear.png", *studio.HERO_SIZE, studio.SAMPLES * 2)


def render_contact():
    names = []
    for tag, (az, el) in {"front": (180, 12), "side": (90, 12), "rear": (0, 12), "three_quarter": (145, 28)}.items():
        studio.render(orbit(az, el, HERO_DISTANCE), f"_c_{tag}.png", studio.CONTACT_TILE, studio.CONTACT_TILE)
        names.append(f"_c_{tag}.png")
    studio.tile_images([names[2], names[3], names[0], names[1]], 2, "contact_sheet.png")
    for name in names:
        os.remove(os.path.join(studio.OUT, name))


REST = {}


def about(point, rotation):
    return Matrix.Translation(point) @ rotation @ Matrix.Translation(-Vector(point))


def pose(yaw, elevation, recoil):
    """The turret and the barrel turned about the collar axis, the barrel also tilted about the trunnion and moved back along its axis."""
    turret, barrel = (bpy.data.objects[PREFIX + name] for name in ("turret", "barrel"))
    for obj in (turret, barrel):
        REST.setdefault(obj.name, obj.matrix_world.copy())
        obj.parent = None
    turn = about(Vector(layout.TURRET_PIVOT), Matrix.Rotation(math.radians(yaw), 4, "Z"))
    tilt = about(Vector(layout.BARREL_PIVOT), Matrix.Rotation(math.radians(elevation), 4, "X"))
    back = Matrix.Translation(-recoil * (Matrix.Rotation(math.radians(elevation), 3, "X") @ Vector((0.0, 1.0, 0.0))))
    turret.matrix_world = turn @ REST[turret.name]
    barrel.matrix_world = turn @ back @ tilt @ REST[barrel.name]
    bpy.context.view_layer.update()


def render_pose():
    names = []
    for label, (yaw, elevation, recoil) in POSES.items():
        pose(yaw, elevation, recoil)
        studio.render(orbit(150, 22, 3.6, target=(0.0, 0.0, 0.8)), f"pose_{label}.png", *studio.POSE_TILE)
        names.append(f"pose_{label}.png")
    pose(0.0, 0.0, 0.0)
    studio.tile_images(names, 3, "pose_sheet.png")


def render_hp_reference():
    material = paint.build_material(100, shaded=True, seat=studio.SEAT)
    parts, _ = geo.build(True, 100)
    for part in parts:
        mesh = bpy.data.meshes.new(f"hp_{part.name}")
        part.bm.to_mesh(mesh)
        obj = bpy.data.objects.new(f"hp_{part.name}", mesh)
        mesh.materials.append(material)
        bpy.context.scene.collection.objects.link(obj)
    studio.render(orbit(145, 24, HERO_DISTANCE), "hp_reference.png", *studio.HERO_SIZE, studio.SAMPLES * 2)
    clear_model()


def render_wear_state(tag):
    studio.rts(f"rts_{tag}.png", 22.0)
    studio.rts(f"rts_far_{tag}.png", 48.0)
    studio.render(orbit(145, 26, WEAR_DISTANCE), f"wear_{tag}.png", studio.WEAR_TILE, studio.WEAR_TILE)
    studio.render(orbit(-32, 26, WEAR_DISTANCE), f"wear_rear_{tag}.png", studio.WEAR_TILE, studio.WEAR_TILE)


def render_entry_group():
    load_model(100)
    steps = {"hero": render_hero, "contact": render_contact, "rts": render_rts_with_references, "pose": render_pose}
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
