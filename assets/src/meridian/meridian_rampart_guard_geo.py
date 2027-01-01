"""Meridian Rampart Guard (`meridian-rampart-guard`) geometry, shared by the low-poly game mesh and the bake source.

`build(hp, wear)` returns Part objects (bmesh, world space, +Y forward, tiles) and effect anchors. A square block of a
man behind a full-height body shield with a sight slot. The shield carries a TEAM panel on its face and the water-cell
backpack a TEAM cover on its back. Wear 100/60/25/0 follows the cumulative table in figure_data.GUARD and adds
geometric wear: the shield rim chips and the lime stripe breaks (60, more at 25), the helmet brow plate cracks (60) and is lost (25), and the
shoulder bar loses its right end (25). The wreck (0) is a staggering guard behind a leaning shield, pending the lying
pose after the export gate exemption.
"""

from dataclasses import replace

from figure_data import GUARD
from figure_limbs import ArmSpec, HelmetSpec, LegSpec, arm, head, hips, leg
from figure_part import box, pose_parts, settle_on_ground, slab, taper
from harvester_geo import IRON, LIME, OXIDE, SLAG, STEEL, V, rect_pts
from scout_buggy_geo import BPart

HIP_Z, SHOULDER_Z = 0.44, 0.70
SHIELD_BACK, SHIELD_FRONT, SHIELD_X = 0.205, 0.24, 0.224
SLOT = (0.07, 0.735, 0.79)
SHIELD_TOP = 0.88
SHIELD_BOTTOM = 0.10
GRIP = (0.0, SHIELD_BACK, 0.50)
ARM_TILT_DEG = 30.0
TOP_INSET = 0.03
CHIP_STEP = 0.02
BAR_RIGHT_END = {100: 0.20, 60: 0.20, 25: 0.15, 0: 0.15}
BROW_HALF_X = {100: 0.082, 60: 0.045, 25: None, 0: None}
RIM_CHIPS = {100: {}, 60: {1: (0.10, 0.05)}, 25: {1: (0.16, 0.07), -1: (0.08, 0.05)}, 0: {1: (0.16, 0.07), -1: (0.08, 0.05)}}
STRIPE_X = {100: (-0.2, 0.2), 60: (-0.2, 0.05), 25: (-0.2, -0.10), 0: (-0.2, -0.10)}

LEG = LegSpec(0.09, HIP_Z, (0.062, 0.07), (0.05, 0.056), 0.095, 0.058, (-0.075, 0.11), True)
ARM = ArmSpec(0.19, SHOULDER_Z, (0.032, 0.05), (0.03, 0.048), 0.45, 0.385, ARM_TILT_DEG)
HELMET = HelmetSpec(0.80, 0.92, (0.086, 0.094), (0.068, 0.076), (0.855, 0.88), 0.752, (0.082, 0.80, 0.84))


def torso(hp, wear):
    P = BPart("torso", hp, (0.0, 0.0, 0.47))
    lower, upper = (-0.125, 0.125, -0.08, 0.09), (-0.148, 0.148, -0.09, 0.11)
    taper(P, lower, 0.47, upper, 0.685, SLAG, ch=0.02)
    P.drop_face(rect_pts(lower, 0.47, upper, 0.685), "T")
    box(P, -0.20, BAR_RIGHT_END[wear], -0.1, 0.12, 0.685, 0.725, IRON, ch=0.012, bolts=0.05, flat_bottom=False)
    for x in (-0.075, 0.075):
        box(P, x - 0.04, x + 0.04, 0.098, 0.125, 0.5, 0.6, OXIDE, drop=("K",), ch=0.0, bolts=0.04)
    return P


def backpack(hp):
    P = BPart("backpack", hp, (0.0, -0.18, 0.52))
    faces = box(P, -0.11, 0.11, -0.24, -0.12, 0.38, 0.66, SLAG, ch=0.014, roles={"T": IRON}, flat_bottom=False)
    cover = [V(-0.095, -0.24, 0.40), V(0.095, -0.24, 0.40), V(0.095, -0.24, 0.65), V(-0.095, -0.24, 0.65)]
    P.plate(cover, 0.01, SLAG, V(0, -1, 0), team=True, ch=0.0)
    if hp:
        P.bolt_ring(faces["T"], 0.05, inset=0.015)
        for z in (0.44, 0.52, 0.60):
            box(P, -0.112, 0.112, -0.2, -0.16, z, z + 0.012, STEEL, ch=0.0)
    return P


def rim_corner(side, chip):
    """Outline points of one top corner, from the shield side up to the top edge; a chip breaks the corner."""
    top_x = side * (SHIELD_X - TOP_INSET)
    if not chip:
        return [(top_x, SHIELD_TOP)]
    width, depth = chip
    broken_z = SHIELD_TOP - depth
    side_x = side * (SHIELD_X - TOP_INSET * (broken_z - SLOT[2]) / (SHIELD_TOP - SLOT[2]))
    inner_x = side * (SHIELD_X - TOP_INSET - width)
    return [(side_x, broken_z), (inner_x + side * CHIP_STEP, broken_z), (inner_x, SHIELD_TOP)]


def shield_top_outline(wear):
    chips = RIM_CHIPS[wear]
    right = rim_corner(1, chips.get(1))
    left = rim_corner(-1, chips.get(-1))
    return [(-SHIELD_X, SLOT[2]), (SHIELD_X, SLOT[2]), *right, *left[::-1]]


def shield_blocks(P, wear):
    x0, z0, z1 = SLOT
    y0, y1 = SHIELD_BACK, SHIELD_FRONT
    box(P, -SHIELD_X, SHIELD_X, y0, y1, SHIELD_BOTTOM, z0, SLAG, ch=0.012, bolts=0.06, flat_bottom=False)
    _, front = slab(P, shield_top_outline(wear), y0, y1, IRON)
    P.bolt_ring(front, 0.06)
    for side in (-1, 1):
        a, b = sorted((side * x0, side * SHIELD_X))
        box(P, a, b, y0, y1, z0, z1, IRON, drop=("T",), ch=0.0, bolts=0.05, flat_bottom=False)


def shield(hp, wear):
    P = BPart("shield", hp, GRIP)
    shield_blocks(P, wear)
    panel = [V(-0.165, SHIELD_FRONT, 0.27), V(0.165, SHIELD_FRONT, 0.27), V(0.165, SHIELD_FRONT, 0.69), V(-0.165, SHIELD_FRONT, 0.69)]
    P.plate(panel, 0.01, SLAG, V(0, 1, 0), team=True, ch=0.0)
    box(P, *STRIPE_X[wear], SHIELD_FRONT, SHIELD_FRONT + 0.008, 0.71, 0.73, LIME, drop=("K",), ch=0.0, flat_bottom=False)
    P.markers["anchor_muzzle"] = V(0.0, SHIELD_FRONT + 0.005, (SLOT[1] + SLOT[2]) / 2)
    return P


def smoke_markers(parts):
    names = {part.name: part for part in parts}
    names["torso"].markers["smoke_torso"] = V(0.0, 0.0, 0.66)
    names["shield"].markers["smoke_shield"] = V(0.0, SHIELD_FRONT, 0.86)


def worn_helmet(wear):
    half_x = BROW_HALF_X[wear]
    return replace(HELMET, brow=None if half_x is None else (half_x, *HELMET.brow[1:]))


def roster(hp, wear):
    return [
        hips(hp, HIP_Z, (0.15, 0.095)), leg(hp, -1, LEG), leg(hp, 1, LEG), torso(hp, wear), head(hp, worn_helmet(wear), 0.725, 0.725),
        backpack(hp), arm(hp, -1, ARM), arm(hp, 1, ARM), shield(hp, wear),
    ]


def build(hp, wear):
    parts = roster(hp, wear)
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
