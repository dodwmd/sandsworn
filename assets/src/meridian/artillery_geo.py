"""Meridian siege artillery geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns (parts, anchors). Parts are bmesh in world space (+Y forward, z up, tiles), built in the
stowed travel pose: barrel on its lock, outriggers folded, spade raised. Every moving part has its pivot on its
hinge, so firing poses are object rotations (artillery_pose.py). Base kit comes from harvester_geo.
Wear 100/60/25/0 changes SHAPE through one cumulative table per part (DAMAGE): static parts carry it in their
vertices, the animated parts (NODE_PARTS: cradle, spade, outriggers) are built at rest and carry it as a node
rotation and offset, so animation stacks on top of the damage pose.
Footprint (stowed, every wear state): length 1.52-1.60, width <= 0.90, height 0.71-0.75 (chapter 00 section 1.3).
"""

import math
from typing import NamedTuple

from mathutils import Matrix, Vector

from harvester_geo import GLASS, IRON, LIME, OXIDE, RUBBER, SLAB, SLAG, STEEL, V, Part, box_pts, rect_pts

TY, TZ = -0.08, 0.62
TRUNNION = Vector((0.0, TY, TZ))
ELEV_FIRE, RECOIL = 28.0, 0.12
BARREL_END = 0.76
TRACK_OUT = 0.37
OUTRIGGER_X = (0.415, 0.45)
OUTRIGGER_HINGE_Z = 0.40
OUTRIGGER_REACH = 0.37
OUTRIGGERS = (("FL", -1, 0.32), ("FR", 1, 0.32), ("BL", -1, -0.52), ("BR", 1, -0.52))
SPADE_HINGE = Vector((0.0, -0.745, 0.14))
STATES = (100, 60, 25, 0)


class Pose(NamedTuple):
    rx: float = 0.0
    ry: float = 0.0
    rz: float = 0.0
    dx: float = 0.0
    dy: float = 0.0
    dz: float = 0.0


REST = Pose()
DAMAGE = {
    "bin": (REST, Pose(rz=1.5), Pose(ry=3.0, rz=1.5, dx=0.02), Pose(rx=5.0, ry=9.0, rz=1.5, dx=0.04, dz=-0.05)),
    "hatch": (REST, Pose(rx=28.0), Pose(rx=62.0, dx=0.03), Pose(rx=62.0, dx=0.03)),
    "travel_lock": (REST, REST, Pose(rz=6.0), Pose(rx=8.0, rz=10.0, dz=-0.07)),
    "skirt_row_L": (REST, Pose(rx=2.0, dz=-0.01), Pose(rx=2.0, dz=-0.01), Pose(rx=2.0, dz=-0.01)),
    "skirt_row_R": (REST, REST, Pose(rx=3.5, dz=-0.03), Pose(rx=6.0, dz=-0.08)),
    "track_L": (REST, REST, REST, Pose(rz=3.0, dy=-0.02)),
    "cheek_R": (REST, REST, REST, Pose(ry=4.0, dx=0.01, dz=-0.03)),
    "shield": (REST, REST, Pose(ry=5.0, dz=-0.012), Pose(ry=6.0, rz=6.0, dx=0.03, dz=-0.02)),
    "cradle": (REST, REST, Pose(rx=-3.5), Pose(rx=-9.0)),
    "spade": (REST, Pose(ry=4.0, dx=0.012), Pose(ry=7.0, rz=2.0, dx=0.012), Pose(ry=10.0, rz=3.0, dx=0.012)),
    "outrigger_FL": (REST, Pose(rx=20.0), Pose(rx=40.0), Pose(rx=70.0)),
    "outrigger_BR": (REST, REST, Pose(rx=-70.0), Pose(rx=-70.0)),
}
NODE_PARTS = ("cradle", "spade", "outrigger_FL", "outrigger_BR")
GONE_FROM = {"skirt_row_L": 25, "hatch": 0, "outrigger_FR": 0, "outrigger_BL": 0}
CRADLE_GROUP = ("cradle", "shield", "barrel")


def damage(name, wear):
    return DAMAGE.get(name, (REST,) * len(STATES))[STATES.index(wear)]


def is_gone(name, wear):
    return name in GONE_FROM and STATES.index(wear) >= STATES.index(GONE_FROM[name])


def apply_damage(P, wear):
    pose = damage(P.name, wear)
    for axis, degrees in (("X", pose.rx), ("Y", pose.ry), ("Z", pose.rz)):
        if degrees:
            P.rotate(axis, degrees)
    if any((pose.dx, pose.dy, pose.dz)):
        P.shift(V(pose.dx, pose.dy, pose.dz))
    return P


def track(hp, side, wear):
    P = Part(f"track_{'L' if side < 0 else 'R'}", hp, (side * 0.29, 0.0, 0.14))
    x0, x1 = sorted((side * 0.215, side * TRACK_OUT))
    pts = rect_pts((x0, x1, -0.57, 0.37), 0.0, (x0, x1, -0.57, 0.37), 0.30)
    P.hexa(pts, IRON, roles={"T": OXIDE, "B": OXIDE}, ch=0.018, flat_bottom=True, drop_bottom=True)
    sg = 10 if not hp else 32
    for ye in (-0.57, 0.37):
        P.cyl(V(x0, ye, 0.13), V(x1, ye, 0.13), 0.13, segs=sg, region=IRON, rot=math.pi / sg)
    if hp:
        for k in range(31):
            y = -0.68 + k * 0.0375
            P.hexa(box_pts(x0 + 0.01 if side < 0 else x1 - 0.004, x1 - 0.01 if side < 0 else x1 + 0.006, y, y + 0.022, 0.0, 0.11), STEEL if k % 7 == 0 else IRON, ch=0.002)
        for yy in (-0.57, -0.30, 0.0, 0.30, 0.37):
            P.cyl(V(side * 0.375, yy, 0.12), V(side * 0.39, yy, 0.12), 0.05, segs=14, region=RUBBER)
            P.cyl(V(side * 0.39, yy, 0.12), V(side * 0.397, yy, 0.12), 0.022, segs=8, region=STEEL)
    return apply_damage(P, wear)


def hull(hp, wear):
    P = Part("hull", hp)
    body = rect_pts((-0.365, 0.365, -0.64, 0.34), 0.12, (-0.30, 0.30, -0.56, 0.12), 0.40)
    P.hexa(body, SLAG, roles={"F": SLAG, "T": IRON, "K": IRON}, ch=0.026, panel=0.24, bolts=0.06)
    P.hexa(rect_pts((-0.365, 0.365, -0.72, -0.58), 0.08, (-0.345, 0.345, -0.72, -0.60), 0.30), SLAB, roles={"T": SLAB, "K": SLAB}, ch=0.03, panel=0.28, bolts=0.07, flat_bottom=True)
    P.hexa(rect_pts((-0.365, 0.365, 0.32, 0.46), 0.06, (-0.365, 0.365, 0.30, 0.36), 0.20), SLAB, roles={"F": SLAB, "T": SLAB}, ch=0.025, panel=0.28, bolts=0.07)
    if hp:
        for k in range(5):
            x = -0.27 + k * 0.12
            P.plate([V(x, -0.72, 0.12), V(x + 0.045, -0.72, 0.12), V(x + 0.115, -0.72, 0.28), V(x + 0.07, -0.72, 0.28)], 0.004, LIME, V(0, -1, 0), ch=0.0)
        for ax in (-0.18, 0.18):
            P.cyl(V(ax, 0.365, 0.12), V(ax, 0.41, 0.12), 0.018, segs=8, region=STEEL)
    return P


def skirt(hp, side, wear):
    tag = "L" if side < 0 else "R"
    P = Part(f"skirt_{tag}", hp, (side * 0.38, 0.0, 0.26))
    x0, x1 = sorted((side * TRACK_OUT, side * 0.39))
    P.hexa(box_pts(x0, x1, -0.64, 0.42, 0.12, 0.38), SLAG, roles={"L": SLAG, "R": SLAG}, ch=0.012, flat_bottom=False, panel=0.22, bolts=0.07, drop_bottom=True)
    return P


def skirt_row(hp, side, wear):
    tag = "L" if side < 0 else "R"
    if is_gone(f"skirt_row_{tag}", wear):
        return None
    P = Part(f"skirt_row_{tag}", hp, (side * 0.40, 0.02, 0.33))
    x0, x1 = sorted((side * 0.39, side * 0.41))
    P.hexa(box_pts(x0, x1, -0.52, 0.02, 0.29, 0.38), SLAG, ch=0.012, flat_bottom=False, bolts=0.07, drop_bottom=True)
    return apply_damage(P, wear)


def bin_(hp, wear):
    P = Part("bin", hp, (0.0, -0.51, 0.40))
    pts = rect_pts((-0.28, 0.28, -0.62, -0.40), 0.38, (-0.22, 0.22, -0.58, -0.44), 0.60)
    roles = {"T": SLAG, "K": SLAG, "F": IRON, "L": SLAG, "R": SLAG}
    faces = P.hexa(pts, SLAG, roles=roles, ch=0.022, flat_bottom=True, bolts=0.06)
    if hp:
        k = faces["K"]
        P.slots(k, 4, 0.01, GLASS, u=(0.2, 0.8), v=(0.2, 0.85))
        for x in (-0.18, -0.06, 0.06, 0.18):
            P.plate([V(x, -0.625, 0.385), V(x + 0.03, -0.625, 0.385), V(x + 0.06, -0.615, 0.50), V(x + 0.03, -0.615, 0.50)], 0.004, LIME, V(0, -1, 0.3), ch=0.0)
    return apply_damage(P, wear)


def hatch(hp, wear):
    if is_gone("hatch", wear):
        return None
    P = Part("hatch", hp, (0.0, -0.56, 0.595))
    P.hexa(box_pts(-0.08, 0.08, -0.56, -0.46, 0.585, 0.625), IRON, ch=0.012, flat_bottom=False, bolts=0.05, panel=0.0)
    if hp:
        P.cyl(V(-0.04, -0.51, 0.63), V(0.04, -0.51, 0.63), 0.012, segs=6, region=STEEL)
    return apply_damage(P, wear)


def cheek(hp, side, wear):
    tag = "L" if side < 0 else "R"
    P = Part(f"cheek_{tag}", hp, (side * 0.245, TY, TZ))
    x0, x1 = sorted((side * 0.20, side * 0.30))
    pts = rect_pts((x0, x1, -0.29, 0.04), 0.38, (x0, x1, -0.21, -0.02), TZ + 0.07)
    outer = "R" if side > 0 else "L"
    roles = {"T": (SLAG, True), outer: (SLAG, True), "K": (SLAG, True), "F": SLAG}
    P.hexa(pts, SLAG, roles=roles, ch=0.018, flat_bottom=True, bolts=0.06)
    if hp:
        P.cyl(V(side * 0.20, TY, TZ), V(side * 0.215, TY, TZ), 0.05, segs=16, region=STEEL)
        for f in list(P.bm.faces):
            if f.is_valid and f[P.team] > 0.5 and f.calc_area() > 0.04 and abs(f.normal.x) > 0.9:
                cells = P.split_grid(f, [0, 0.12, 0.88, 1], [0, 0.12, 0.88, 1])
                P.recess([cells[(1, 1)]], 0.004, 0.004)
    return apply_damage(P, wear)


def trav_lock(hp, wear):
    P = Part("travel_lock", hp, (0.0, 0.22, 0.34))
    for s in (-1, 1):
        P.hexa(box_pts(s * 0.075 - 0.02, s * 0.075 + 0.02, 0.18, 0.26, 0.22, 0.585), IRON, ch=0.0, flat_bottom=True)
    P.hexa(box_pts(-0.10, 0.10, 0.18, 0.26, 0.22, 0.34), OXIDE, ch=0.0, bolts=0.05)
    return apply_damage(P, wear)


def cradle(hp, wear):
    P = Part("cradle", hp, TRUNNION)
    P.hexa(box_pts(-0.145, 0.145, -0.20, 0.02, TZ - 0.10, TZ - 0.055), IRON, roles={"L": OXIDE, "R": OXIDE}, ch=0.0, flat_bottom=False, bolts=0.06, drop_bottom=False)
    segs = 6 if not hp else 16
    for s in (-1, 1):
        P.hexa(box_pts(s * 0.10 - 0.025, s * 0.10 + 0.025, -0.18, 0.0, TZ - 0.055, TZ + 0.08), IRON, ch=0.0, flat_bottom=False, bolts=0.05, drop_bottom=False)
        P.cyl(V(s * 0.105, -0.17, TZ + 0.04), V(s * 0.105, 0.04, TZ + 0.04), 0.022, segs=segs, region=STEEL)
        P.cyl(V(s * 0.198, TY, TZ), V(s * 0.125, TY, TZ), 0.036, segs=segs, region=STEEL)
    return P


def shield(hp, wear):
    P = Part("shield", hp, TRUNNION)
    front = rect_pts((-0.28, 0.28, 0.07, 0.14), TZ - 0.13, (-0.24, 0.24, 0.02, 0.07), TZ + 0.07)
    faces = P.hexa(front, SLAG, roles={"K": IRON}, ch=0.02, flat_bottom=False, bolts=0.06, drop_bottom=False)
    bands = P.split_grid(faces["F"], [0, 0.25, 1], [0, 1])
    bands[(1, 0)][P.team] = 1.0
    if hp:
        for band in bands.values():
            P.panelize(band, 0.195)
    if hp:
        for x in (-0.20, 0.20):
            P.plate([V(x - 0.02, 0.142, TZ - 0.12), V(x + 0.02, 0.142, TZ - 0.12), V(x + 0.012, 0.092, TZ + 0.05), V(x - 0.028, 0.092, TZ + 0.05)], 0.004, LIME, V(0, 1, 0), ch=0.0)
    P.cyl(V(0.0, 0.09, TZ), V(0.0, 0.12, TZ), 0.095, segs=10 if not hp else 28, region=STEEL)
    roof = rect_pts((-0.19, 0.19, 0.0, 0.07), TZ + 0.07, (-0.17, 0.17, -0.16, 0.03), TZ + 0.115)
    P.hexa(roof, SLAG, roles={"T": (SLAG, True), "F": LIME, "K": IRON}, ch=0.018, flat_bottom=False, bolts=0.06, drop_bottom=False)
    if hp:
        for f in list(P.bm.faces):
            if f.is_valid and f[P.team] > 0.5 and f.normal.z > 0.9 and f.calc_area() > 0.03:
                cells = P.split_grid(f, [0, 0.06, 0.94, 1], [0, 0.08, 0.92, 1])
                P.recess([cells[(1, 1)]], 0.004, 0.004)
    return apply_damage(P, wear)


def barrel(hp, wear):
    P = Part("barrel", hp, TRUNNION)
    sg = 8 if not hp else 28
    P.hexa(box_pts(-0.075, 0.075, -0.22, -0.04, TZ - 0.065, TZ + 0.075), IRON, ch=0.012, flat_bottom=False, bolts=0.05, drop_bottom=False)
    tube_end = 0.40 if wear == 0 else 0.65
    P.cyl(V(0, -0.04, TZ), V(0, 0.10, TZ), 0.064, segs=sg, region=OXIDE)
    P.cyl(V(0, 0.10, TZ), V(0, tube_end, TZ), 0.040, segs=sg, region=IRON)
    if wear:
        P.cyl(V(0, 0.30, TZ), V(0, 0.42, TZ), 0.058, segs=sg, region=SLAG)
        P.cyl(V(0, 0.48, TZ), V(0, 0.54, TZ), 0.050, segs=sg, region=OXIDE)
    if hp:
        for y in (0.16, 0.24, 0.60):
            P.cyl(V(0, y, TZ), V(0, y + 0.012, TZ), 0.048, segs=sg, region=STEEL)
        for k in range(6):
            ang = k * math.pi / 3
            P.cyl(V(0.07 * math.cos(ang), -0.03, TZ + 0.07 * math.sin(ang)), V(0.07 * math.cos(ang), 0.03, TZ + 0.07 * math.sin(ang)), 0.008, segs=6, region=STEEL)
    if wear:
        P.hexa(box_pts(-0.045, 0.045, 0.65, BARREL_END, TZ - 0.045, TZ + 0.045), OXIDE, ch=0.0, flat_bottom=False, drop_bottom=False)
        for y in (0.65, 0.695, 0.73):
            P.hexa(box_pts(-0.075, 0.075, y, y + 0.03, TZ - 0.075, TZ + 0.075), IRON, roles={"F": STEEL}, ch=0.0, flat_bottom=False, drop_bottom=False)
    return P


BROKEN_HINGE = Vector((0.10, 0.52, 0.07))
BROKEN_TURN, BROKEN_SHIFT = -14.0, V(0.0, 0.01, 0.0)
BROKEN_MUZZLE = Vector((0.10, 0.74, 0.07))
BROKEN_PIVOT = BROKEN_HINGE + BROKEN_SHIFT


def broken_tip_position():
    turn = Matrix.Rotation(math.radians(BROKEN_TURN), 4, "Z")
    return BROKEN_HINGE + turn @ (BROKEN_MUZZLE - BROKEN_HINGE) + BROKEN_SHIFT


def barrel_tip(hp, wear):
    P = Part("barrel_tip", hp, BROKEN_PIVOT)
    sg = 8 if not hp else 28
    P.cyl(V(0.10, 0.52, 0.07), V(0.10, 0.67, 0.07), 0.040, segs=sg, region=IRON)
    P.hexa(box_pts(0.055, 0.145, 0.67, 0.74, 0.025, 0.115), OXIDE, ch=0.012, flat_bottom=False, drop_bottom=False)
    P.rotate("Z", BROKEN_TURN, BROKEN_HINGE)
    P.shift(BROKEN_SHIFT)
    return P


def outrigger_hinge(side, hy):
    return Vector((side * sum(OUTRIGGER_X) / 2, hy, OUTRIGGER_HINGE_Z))


def outrigger(hp, tag, side, hy, wear):
    name = f"outrigger_{tag}"
    if is_gone(name, wear):
        return None
    hinge = outrigger_hinge(side, hy)
    P = Part(name, hp, hinge)
    xa, xb = sorted((side * OUTRIGGER_X[0], side * OUTRIGGER_X[1]))
    low = OUTRIGGER_HINGE_Z - OUTRIGGER_REACH
    P.hexa(box_pts(xa, xb, hy - 0.03, hy + 0.03, low, OUTRIGGER_HINGE_Z + 0.04), OXIDE, roles={"L": IRON, "R": IRON}, ch=0.0, flat_bottom=False, bolts=0.05, drop_bottom=False)
    pa, pb = sorted((side * (OUTRIGGER_X[0] - 0.003), side * OUTRIGGER_X[1]))
    P.hexa(box_pts(pa, pb, hy - 0.06, hy + 0.06, 0.0, low + 0.005), SLAB, ch=0.0, flat_bottom=True, bolts=0.05)
    if hp:
        P.cyl(V(xa, hy, hinge.z), V(xb, hy, hinge.z), 0.016, segs=10, region=STEEL)
    P.rotate_axis((1, 0, 0), fold_degrees(hy), hinge)
    return P


def fold_degrees(hy):
    return -90 if hy > 0 else 90


def spade(hp, wear):
    P = Part("spade", hp, SPADE_HINGE)
    y0, y1 = SPADE_HINGE.y - 0.045, SPADE_HINGE.y
    P.hexa(box_pts(-0.30, 0.30, y0, y1, 0.14, 0.54), SLAB, roles={"K": SLAB, "F": IRON}, ch=0.02, flat_bottom=False, panel=0.24, bolts=0.07, drop_bottom=False)
    for x in (-0.22, 0.0, 0.22):
        P.hexa(box_pts(x - 0.025, x + 0.025, y0 - 0.025, y0, 0.18, 0.50), IRON, ch=0.0, flat_bottom=False, drop_bottom=False)
    P.hexa(box_pts(-0.32, 0.32, y0 - 0.03, y0 + 0.01, 0.14, 0.19), OXIDE, ch=0.0, flat_bottom=False, bolts=0.06, drop_bottom=False)
    if hp:
        for x in (-0.22, 0.0, 0.22):
            P.plate([V(x - 0.012, y0 - 0.026, 0.20), V(x + 0.012, y0 - 0.026, 0.20), V(x + 0.032, y0 - 0.026, 0.48), V(x - 0.032, y0 - 0.026, 0.48)], 0.003, LIME, V(0, -1, 0), ch=0.0)
    return P


EXHAUST_X, EXHAUST_Y = -0.24, -0.345


def exhaust(hp, wear):
    P = Part("exhaust", hp)
    top = 0.49 if wear > 25 else 0.45
    P.hexa(box_pts(-0.29, -0.19, -0.385, -0.305, 0.32, 0.41), IRON, roles={"T": SLAG}, ch=0.0, flat_bottom=True, bolts=0.05)
    P.cyl(V(EXHAUST_X, EXHAUST_Y, 0.41), V(EXHAUST_X, EXHAUST_Y, top), 0.03, segs=6, region=IRON, caps=False)
    P.cyl(V(EXHAUST_X, EXHAUST_Y, top), V(EXHAUST_X, EXHAUST_Y, top + 0.015), 0.038, segs=6, region=OXIDE)
    return P


def group_matrix(elev):
    return Matrix.Translation(TRUNNION) @ Matrix.Rotation(math.radians(elev), 4, "X") @ Matrix.Translation(-TRUNNION)


def muzzle_mount(wear):
    return ("barrel_tip", BROKEN_PIVOT) if wear == 0 else ("barrel", TRUNNION)


def anchors_for(wear):
    m = group_matrix(damage("cradle", wear).rx)
    tip = broken_tip_position() if wear == 0 else V(0.0, BARREL_END, TZ)
    stack = 0.51 if wear > 25 else 0.47
    anchors = {"anchor_muzzle": tip, "anchor_exhaust": V(EXHAUST_X, EXHAUST_Y, stack), "anchor_spade_dust": V(0.0, -0.84, 0.04)}
    if wear == 25:
        anchors.update(smoke_cradle=m @ V(0.0, 0.0, TZ + 0.18), smoke_bin=V(0.02, -0.51, 0.66), smoke_hull=V(0.18, 0.08, 0.41))
    if wear == 0:
        anchors.update(smoke_cradle=m @ V(0.0, 0.0, TZ + 0.18), smoke_bin=V(0.04, -0.51, 0.60))
    return anchors


def build(hp, wear):
    parts = [hull(hp, wear), bin_(hp, wear), hatch(hp, wear), exhaust(hp, wear), trav_lock(hp, wear)]
    for s in (-1, 1):
        parts += [track(hp, s, wear), skirt(hp, s, wear), skirt_row(hp, s, wear), cheek(hp, s, wear)]
    parts += [cradle(hp, wear), shield(hp, wear), barrel(hp, wear)]
    if wear == 0:
        parts.append(barrel_tip(hp, wear))
    parts.append(spade(hp, wear))
    for tag, s, hy in OUTRIGGERS:
        parts.append(outrigger(hp, tag, s, hy, wear))
    parts = [p for p in parts if p is not None]
    for i, p in enumerate(parts):
        p.finish(i)
    return parts, anchors_for(wear)
