"""Meridian Rifle Squad (`infantry`) geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns Part objects (bmesh, world space, +Y forward, tiles) and effect anchors. Wear 100/60/25/0
(0 = wreck, the figure is down) changes the shape through the cumulative table in figure_data.INFANTRY. The figure is
stocky: heavy boots, a cape-like mantle over the shoulders and chest (the TEAM zone) and a backpack with a TEAM cover.
"""

from dataclasses import replace

from figure_data import INFANTRY, part_present
from figure_limbs import ArmSpec, HelmetSpec, LegSpec, arm, head, hips, leg
from figure_part import FigurePart, box, drop_plane, pose_parts, prism, settle_on_ground, taper
from harvester_geo import IRON, LIME, OXIDE, SLAG, STEEL, V, rect_pts

HIP_Z, WAIST_Z, SHOULDER_Z, NECK_Z = 0.44, 0.47, 0.70, 0.725
LEG_X, ARM_X = 0.085, 0.16
BOOT_TOP = 0.095
RIFLE_X, RIFLE_Z = 0.18, 0.46
MUZZLE_Y = 0.24
ARM_R_CARRY_DEG = 35.0
ARM_L_HANG_DEG = 6.0


LEG = LegSpec(LEG_X, HIP_Z, (0.062, 0.07), (0.05, 0.054), BOOT_TOP, 0.058, (-0.07, 0.105), False)
ARM = ArmSpec(ARM_X, SHOULDER_Z, (0.036, 0.047), (0.034, 0.045), 0.45, 0.385, 0.0)
HELMET = HelmetSpec(0.80, 0.90, (0.078, 0.088), (0.064, 0.074), (0.845, 0.865), 0.752, (0.07, 0.80, 0.835))


def torso(hp):
    P = FigurePart("torso", hp, (0.0, 0.0, WAIST_Z))
    lower, upper = (-0.12, 0.12, -0.09, 0.09), (-0.14, 0.14, -0.10, 0.10)
    top = 0.685
    pts = rect_pts(lower, WAIST_Z, upper, top)
    taper(P, lower, WAIST_Z, upper, top, SLAG, ch=0.02, panel=0.0, bolts=0.0)
    P.drop_face(pts, "T")
    for k, x in enumerate((-0.07, 0.0, 0.07)):
        box(P, x - 0.025, x + 0.025, 0.088, 0.118, 0.495, 0.545, IRON, ch=0.0, bolts=0.03 if k == 1 else 0.0)
    return P


MANTLE_PROFILE = [
    (0.165, 0.600), (0.165, 0.705), (0.130, 0.742), (-0.120, 0.742), (-0.165, 0.705), (-0.165, 0.600),
    (-0.137, 0.600), (-0.137, 0.690), (-0.105, 0.718), (0.105, 0.718), (0.137, 0.695), (0.137, 0.600),
]
MANTLE_TEAM_EDGES = range(3)


def mantle(hp):
    P = FigurePart("mantle", hp, (0.0, 0.0, NECK_Z))
    prism(P, MANTLE_PROFILE, -0.18, 0.18, lambda i: SLAG, lambda i: i in MANTLE_TEAM_EDGES)
    if hp:
        for face in [f for f in P.bm.faces if f[P.team] > 0.5 and f.calc_area() > 0.02]:
            P.bolt_ring(face, 0.06, inset=0.02)
    return P


def backpack(hp):
    P = FigurePart("backpack", hp, (0.0, -0.185, 0.50))
    faces = box(P, -0.10, 0.10, -0.235, -0.14, 0.36, 0.57, OXIDE, ch=0.014, roles={"T": SLAG}, flat_bottom=False)
    back = [V(-0.075, -0.235, 0.40), V(0.075, -0.235, 0.40), V(0.075, -0.235, 0.54), V(-0.075, -0.235, 0.54)]
    P.plate(back, 0.01, SLAG, V(0, -1, 0), team=True, ch=0.0)
    pennant = [V(-0.1, -0.225, 0.49), V(-0.1, -0.15, 0.49), V(-0.1, -0.15, 0.55), V(-0.1, -0.225, 0.55)]
    P.plate(pennant, 0.008, LIME, V(-1, 0, 0), ch=0.0)
    if hp:
        P.bolt_ring(faces["T"], 0.05, inset=0.015)
    return P


def shoulder_plate(hp):
    P = FigurePart("shoulder_plate", hp, (-0.15, 0.0, 0.742))
    box(P, -0.20, -0.10, -0.07, 0.065, 0.742, 0.776, IRON, drop=("F",), ch=0.01, bolts=0.04)
    box(P, -0.195, -0.105, 0.065, 0.075, 0.742, 0.768, LIME, drop=("K",), ch=0.0)
    return P


RIFLE_PROFILE = [
    (-0.12, 0.425), (-0.02, 0.43), (0.10, 0.434), (0.20, 0.434), (0.20, 0.486), (0.10, 0.50), (-0.02, 0.50), (-0.12, 0.50),
]
RIFLE_REGIONS = [OXIDE, IRON, SLAG, SLAG, SLAG, IRON, IRON, OXIDE]


def rifle(hp):
    P = FigurePart("rifle", hp, (RIFLE_X, 0.0, RIFLE_Z))
    prism(P, RIFLE_PROFILE, RIFLE_X - 0.026, RIFLE_X + 0.026, lambda i: RIFLE_REGIONS[i])
    P.cyl(V(RIFLE_X, 0.2, RIFLE_Z), V(RIFLE_X, MUZZLE_Y, RIFLE_Z), 0.02, segs=8 if hp else 6, region=STEEL if hp else IRON)
    drop_plane(P, (RIFLE_X, 0.2, RIFLE_Z), (0, -1, 0))
    P.markers["anchor_muzzle"] = V(RIFLE_X, MUZZLE_Y, RIFLE_Z)
    return P


def marker(hp):
    P = FigurePart("marker", hp, (0.0, -0.225, 0.0))
    box(P, -0.06, 0.06, -0.245, -0.205, 0.0, 0.84, SLAG, ch=0.012, bolts=0.05, flat_bottom=False)
    box(P, -0.062, 0.062, -0.207, -0.203, 0.70, 0.76, LIME, ch=0.0, flat_bottom=False)
    return P


def smoke_markers(parts):
    names = {part.name: part for part in parts}
    names["torso"].markers["smoke_torso"] = V(0.0, 0.0, 0.64)
    names["backpack"].markers["smoke_pack"] = V(0.0, -0.19, 0.58)


def roster(hp, wear):
    makers = {
        "hips": lambda h: hips(h, HIP_Z, (0.14, 0.09)), "leg_L": lambda h: leg(h, -1, LEG), "leg_R": lambda h: leg(h, 1, LEG),
        "torso": torso, "head": lambda h: head(h, HELMET, NECK_Z, 0.685),
        "mantle": mantle, "backpack": backpack, "shoulder_plate": shoulder_plate, "arm_L": lambda h: arm(h, -1, replace(ARM, tilt_deg=ARM_L_HANG_DEG)),
        "arm_R": lambda h: arm(h, 1, replace(ARM, tilt_deg=ARM_R_CARRY_DEG)), "rifle": rifle, "marker": marker,
    }
    return [make(hp) for name, make in makers.items() if part_present(INFANTRY, name, wear)]


def build(hp, wear):
    parts = roster(hp, wear)
    smoke_markers(parts)
    pose_parts(parts, INFANTRY, wear)
    if wear == 0:
        settle_on_ground(parts, fixed=("marker",))
    for index, part in enumerate(parts):
        part.finish(index)
    anchors = {}
    for part in parts:
        anchors.update(part.markers)
    if wear > 25:
        anchors = {name: pos for name, pos in anchors.items() if not name.startswith("smoke_")}
    return parts, anchors

