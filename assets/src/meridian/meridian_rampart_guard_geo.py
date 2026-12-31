"""Meridian Rampart Guard (`meridian-rampart-guard`) geometry, shared by the low-poly game mesh and the bake source.

`build(hp, wear)` returns Part objects (bmesh, world space, +Y forward, tiles) and effect anchors. A square block of a
man behind a full-height body shield with a sight slot. The shield carries a TEAM panel on its face and the water-cell
backpack a TEAM cover on its back. Wear 100/60/25/0 (0 = wreck, the guard is down, the shield stands leaning back)
follows the cumulative table in figure_data.GUARD.
"""

from figure_data import GUARD
from figure_limbs import ArmSpec, HelmetSpec, LegSpec, arm, head, hips, leg
from figure_part import FigurePart, box, pose_parts, settle_on_ground, taper
from harvester_geo import IRON, LIME, OXIDE, SLAG, STEEL, V, rect_pts

HIP_Z, SHOULDER_Z = 0.44, 0.70
SHIELD_BACK, SHIELD_FRONT, SHIELD_X = 0.205, 0.24, 0.224
SLOT = (0.07, 0.735, 0.79)
SHIELD_TOP = 0.88
SHIELD_BOTTOM = 0.10
GRIP = (0.0, SHIELD_BACK, 0.50)
ARM_TILT_DEG = 30.0

LEG = LegSpec(0.09, HIP_Z, (0.062, 0.07), (0.05, 0.056), 0.095, 0.058, (-0.075, 0.11), True)
ARM = ArmSpec(0.19, SHOULDER_Z, (0.032, 0.05), (0.03, 0.048), 0.45, 0.385, ARM_TILT_DEG)
HELMET = HelmetSpec(0.80, 0.92, (0.086, 0.094), (0.068, 0.076), (0.855, 0.88), 0.752, (0.082, 0.80, 0.84))


def torso(hp):
    P = FigurePart("torso", hp, (0.0, 0.0, 0.47))
    lower, upper = (-0.125, 0.125, -0.08, 0.09), (-0.148, 0.148, -0.09, 0.11)
    taper(P, lower, 0.47, upper, 0.685, SLAG, ch=0.02)
    P.drop_face(rect_pts(lower, 0.47, upper, 0.685), "T")
    box(P, -0.20, 0.20, -0.1, 0.12, 0.685, 0.725, IRON, ch=0.012, bolts=0.05, flat_bottom=False)
    for x in (-0.075, 0.075):
        box(P, x - 0.04, x + 0.04, 0.098, 0.125, 0.5, 0.6, OXIDE, drop=("K",), ch=0.0, bolts=0.04)
    return P


def backpack(hp):
    P = FigurePart("backpack", hp, (0.0, -0.18, 0.52))
    faces = box(P, -0.11, 0.11, -0.24, -0.12, 0.38, 0.66, SLAG, ch=0.014, roles={"T": IRON}, flat_bottom=False)
    cover = [V(-0.095, -0.24, 0.40), V(0.095, -0.24, 0.40), V(0.095, -0.24, 0.65), V(-0.095, -0.24, 0.65)]
    P.plate(cover, 0.01, SLAG, V(0, -1, 0), team=True, ch=0.0)
    if hp:
        P.bolt_ring(faces["T"], 0.05, inset=0.015)
        for z in (0.44, 0.52, 0.60):
            box(P, -0.112, 0.112, -0.2, -0.16, z, z + 0.012, STEEL, ch=0.0)
    return P


def shield_blocks(P):
    x0, z0, z1 = SLOT
    y0, y1 = SHIELD_BACK, SHIELD_FRONT
    box(P, -SHIELD_X, SHIELD_X, y0, y1, SHIELD_BOTTOM, z0, SLAG, ch=0.012, bolts=0.06, flat_bottom=False)
    taper(P, (-SHIELD_X, SHIELD_X, y0, y1), z1, (-SHIELD_X + 0.03, SHIELD_X - 0.03, y0, y1), SHIELD_TOP, IRON, ch=0.012, bolts=0.06, flat_bottom=False, drop_bottom=False)
    for side in (-1, 1):
        a, b = sorted((side * x0, side * SHIELD_X))
        box(P, a, b, y0, y1, z0, z1, IRON, drop=("T",), ch=0.0, bolts=0.05, flat_bottom=False)


def shield(hp):
    P = FigurePart("shield", hp, GRIP)
    shield_blocks(P)
    panel = [V(-0.165, SHIELD_FRONT, 0.27), V(0.165, SHIELD_FRONT, 0.27), V(0.165, SHIELD_FRONT, 0.69), V(-0.165, SHIELD_FRONT, 0.69)]
    P.plate(panel, 0.01, SLAG, V(0, 1, 0), team=True, ch=0.0)
    box(P, -0.2, 0.2, SHIELD_FRONT, SHIELD_FRONT + 0.008, 0.71, 0.73, LIME, drop=("K",), ch=0.0, flat_bottom=False)
    P.markers["anchor_muzzle"] = V(0.0, SHIELD_FRONT + 0.005, (SLOT[1] + SLOT[2]) / 2)
    return P


def smoke_markers(parts):
    names = {part.name: part for part in parts}
    names["torso"].markers["smoke_torso"] = V(0.0, 0.0, 0.66)
    names["shield"].markers["smoke_shield"] = V(0.0, SHIELD_FRONT, 0.86)


def roster(hp):
    return [
        hips(hp, HIP_Z, (0.15, 0.095)), leg(hp, -1, LEG), leg(hp, 1, LEG), torso(hp), head(hp, HELMET, 0.725, 0.725),
        backpack(hp), arm(hp, -1, ARM), arm(hp, 1, ARM), shield(hp),
    ]


def build(hp, wear):
    parts = roster(hp)
    smoke_markers(parts)
    pose_parts(parts, GUARD, wear)
    if wear == 0:
        settle_on_ground(parts)
    for index, part in enumerate(parts):
        part.finish(index)
    anchors = {}
    for part in parts:
        anchors.update(part.markers)
    if wear > 25:
        anchors = {name: pos for name, pos in anchors.items() if not name.startswith("smoke_")}
    return parts, anchors
