"""Meridian siege artillery geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns (parts, anchors). Parts are bmesh in world space (+Y forward, z up, tiles), built in the
stowed travel pose: barrel on its lock, outriggers folded, spade raised. Every moving part has its pivot on its
hinge, so firing poses are object rotations (artillery_pose.py). Base kit comes from harvester_geo.
Wear 100/60/25/0 changes SHAPE: skirts, hatch, shield, barrel droop, spade, outriggers, a broken barrel.
"""

import math

from mathutils import Matrix, Vector

from harvester_geo import GLASS, IRON, LIME, OXIDE, RUBBER, SLAB, SLAG, STEEL, V, Part, box_pts, rect_pts

TY, TZ = -0.08, 0.52
TRUNNION = Vector((0.0, TY, TZ))
ELEV_FIRE, RECOIL = 28.0, 0.20
OUTRIGGERS = (("FL", -1, 0.28), ("FR", 1, 0.28), ("BL", -1, -0.46), ("BR", 1, -0.46))
SPADE_HINGE = Vector((0.0, -0.76, 0.14))


def track(hp, side, wear):
    P = Part(f"track_{'L' if side < 0 else 'R'}", hp, (side * 0.33, 0.0, 0.14))
    x0, x1 = sorted((side * 0.25, side * 0.405))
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
            P.cyl(V(side * 0.41, yy, 0.12), V(side * 0.425, yy, 0.12), 0.05, segs=14, region=RUBBER)
            P.cyl(V(side * 0.425, yy, 0.12), V(side * 0.432, yy, 0.12), 0.022, segs=8, region=STEEL)
    if wear == 0 and side < 0:
        P.rotate("Z", 3.0, V(side * 0.33, 0.0, 0.0))
        P.shift(V(-0.03, -0.02, 0.0))
    return P


def hull(hp, wear):
    P = Part("hull", hp)
    body = rect_pts((-0.40, 0.40, -0.64, 0.34), 0.12, (-0.335, 0.335, -0.56, 0.12), 0.40)
    P.hexa(body, SLAG, roles={"F": SLAG, "T": IRON, "K": IRON}, ch=0.026, panel=0.24, bolts=0.06)
    P.hexa(rect_pts((-0.40, 0.40, -0.72, -0.58), 0.08, (-0.38, 0.38, -0.72, -0.60), 0.30), SLAB, roles={"T": SLAB, "K": SLAB}, ch=0.03, panel=0.28, bolts=0.07, flat_bottom=True)
    P.hexa(rect_pts((-0.40, 0.40, 0.32, 0.46), 0.06, (-0.40, 0.40, 0.30, 0.36), 0.20), SLAB, roles={"F": SLAB, "T": SLAB}, ch=0.025, panel=0.28, bolts=0.07)
    if hp:
        for k in range(5):
            x = -0.30 + k * 0.15
            P.plate([V(x, -0.72, 0.12), V(x + 0.045, -0.72, 0.12), V(x + 0.115, -0.72, 0.28), V(x + 0.07, -0.72, 0.28)], 0.004, LIME, V(0, -1, 0), ch=0.0)
        for ax in (-0.18, 0.18):
            P.cyl(V(ax, 0.365, 0.12), V(ax, 0.41, 0.12), 0.018, segs=8, region=STEEL)
    return P


def skirt(hp, side, wear):
    tag = "L" if side < 0 else "R"
    P = Part(f"skirt_{tag}", hp, (side * 0.43, 0.0, 0.26))
    x0, x1 = sorted((side * 0.405, side * 0.44))
    P.hexa(box_pts(x0, x1, -0.64, 0.42, 0.12, 0.38), SLAG, roles={"L": SLAG, "R": SLAG}, ch=0.012, flat_bottom=False, panel=0.22, bolts=0.07, drop_bottom=True)
    return P


def skirt_row(hp, side, wear):
    tag = "L" if side < 0 else "R"
    P = Part(f"skirt_row_{tag}", hp, (side * 0.455, 0.0, 0.33))
    x0, x1 = sorted((side * 0.44, side * 0.472))
    roles = {"L": (SLAG, True), "R": (SLAG, True), "T": SLAG, "F": SLAG, "K": SLAG}
    P.hexa(box_pts(x0, x1, -0.52, 0.02, 0.29, 0.38), SLAG, roles=roles, ch=0.012, flat_bottom=False, bolts=0.07, drop_bottom=True)
    if hp:
        for f in list(P.bm.faces):
            if f.is_valid and f[P.team] > 0.5 and f.calc_area() > 0.05 and abs(f.normal.x) > 0.9:
                cells = P.split_grid(f, [0, 0.04, 0.96, 1], [0, 0.12, 0.88, 1])
                P.recess([cells[(1, 1)]], 0.003, 0.003)
    if wear == 60 and side < 0:
        P.rotate("Z", 1.6, V(side * 0.455, 0.02, 0.33))
        P.shift(V(side * 0.03, 0, 0))
    if wear <= 25 and side < 0:
        return None
    if wear == 25 and side > 0:
        P.rotate("Z", -3.5, V(side * 0.455, 0.02, 0.33))
        P.shift(V(side * 0.05, 0, -0.03))
    if wear == 0 and side > 0:
        P.rotate("Z", 6.0, V(side * 0.455, 0.02, 0.33))
        P.shift(V(side * 0.03, 0, -0.08))
    return P


def bin_(hp, wear):
    P = Part("bin", hp, (0.0, -0.43, 0.40))
    pts = rect_pts((-0.31, 0.31, -0.60, -0.24), 0.38, (-0.23, 0.23, -0.52, -0.30), 0.62)
    roles = {"T": (SLAG, True), "K": SLAG, "F": IRON, "L": SLAG, "R": SLAG}
    faces = P.hexa(pts, SLAG, roles=roles, ch=0.022, flat_bottom=True, bolts=0.06)
    cells = P.split_grid(faces["K"], [0, 1], [0, 0.74, 1])
    cells[(0, 1)][P.team] = 1.0
    faces["K"] = cells[(0, 0)]
    if hp:
        for f in list(P.bm.faces):
            if f.is_valid and f[P.team] > 0.5 and f.normal.z > 0.9 and f.calc_area() > 0.05:
                cells = P.split_grid(f, [0, 0.07, 0.93, 1], [0, 0.07, 0.93, 1])
                P.recess([cells[(1, 1)]], 0.004, 0.004)
        k = faces["K"]
        if k.is_valid:
            P.slots(k, 4, 0.01, GLASS, u=(0.2, 0.8), v=(0.2, 0.85))
        for x in (-0.20, -0.07, 0.06, 0.19):
            P.plate([V(x, -0.605, 0.385), V(x + 0.03, -0.605, 0.385), V(x + 0.06, -0.595, 0.50), V(x + 0.03, -0.595, 0.50)], 0.004, LIME, V(0, -1, 0.3), ch=0.0)
    if wear == 60:
        P.rotate("Z", 1.5)
    if wear == 25:
        P.shift(V(0.02, 0, 0))
        P.rotate("Y", 3.0)
    if wear == 0:
        P.shift(V(0.04, 0.0, -0.05))
        P.rotate("Y", 9.0)
        P.rotate("X", 5.0)
    return P


def hatch(hp, wear):
    P = Part("hatch", hp, (0.0, -0.50, 0.625))
    P.hexa(box_pts(-0.08, 0.08, -0.50, -0.36, 0.615, 0.655), IRON, ch=0.012, flat_bottom=False, bolts=0.05, panel=0.0)
    if hp:
        P.cyl(V(-0.04, -0.43, 0.66), V(0.04, -0.43, 0.66), 0.012, segs=6, region=STEEL)
    if wear == 60:
        P.rotate("X", 28)
    if wear == 25:
        P.rotate("X", 62)
        P.shift(V(0.03, 0, 0))
    if wear == 0:
        return None
    return P


def cheek(hp, side, wear):
    tag = "L" if side < 0 else "R"
    P = Part(f"cheek_{tag}", hp, (side * 0.22, TY, TZ))
    x0, x1 = sorted((side * 0.185, side * 0.305))
    pts = rect_pts((x0, x1, -0.28, 0.05), 0.38, (x0 + (0.012 if side > 0 else 0.0), x1 - (0.0 if side > 0 else 0.012), -0.20, 0.0), 0.62)
    roles = {"T": (SLAG, True), "L": (SLAG, True), "R": (SLAG, True), "F": SLAG, "K": SLAG}
    P.hexa(pts, SLAG, roles=roles, ch=0.018, flat_bottom=True, bolts=0.06)
    if hp:
        P.cyl(V(side * 0.185, TY, TZ), V(side * 0.215, TY, TZ), 0.05, segs=16, region=STEEL)
        for f in list(P.bm.faces):
            if f.is_valid and f[P.team] > 0.5 and f.calc_area() > 0.04 and abs(f.normal.x) > 0.9:
                cells = P.split_grid(f, [0, 0.12, 0.88, 1], [0, 0.12, 0.88, 1])
                P.recess([cells[(1, 1)]], 0.004, 0.004)
    if wear == 0 and side > 0:
        P.rotate("Y", 4.0)
        P.shift(V(0.01, 0, -0.03))
    return P


def trav_lock(hp, wear):
    P = Part("travel_lock", hp, (0.0, 0.22, 0.34))
    for s in (-1, 1):
        P.hexa(box_pts(s * 0.075 - 0.02, s * 0.075 + 0.02, 0.18, 0.26, 0.22, 0.47), IRON, ch=0.0, flat_bottom=True)
    P.hexa(box_pts(-0.10, 0.10, 0.18, 0.26, 0.22, 0.34), OXIDE, ch=0.0, bolts=0.05)
    if wear == 25:
        P.rotate("Y", -12)
    if wear == 0:
        P.shift(V(0.06, 0.02, 0.0))
        P.rotate("Z", 25)
    return P


def cradle(hp, wear):
    P = Part("cradle", hp, TRUNNION)
    P.hexa(box_pts(-0.145, 0.145, -0.26, 0.02, TZ - 0.12, TZ - 0.07), IRON, roles={"L": OXIDE, "R": OXIDE}, ch=0.0, flat_bottom=False, bolts=0.06, drop_bottom=False)
    for s in (-1, 1):
        P.hexa(box_pts(s * 0.10 - 0.025, s * 0.10 + 0.025, -0.24, 0.0, TZ - 0.07, TZ + 0.08), IRON, ch=0.0, flat_bottom=False, bolts=0.05, drop_bottom=False)
        P.cyl(V(s * 0.105, -0.22, TZ + 0.04), V(s * 0.105, 0.04, TZ + 0.04), 0.022, segs=6 if not hp else 16, region=STEEL)
        P.cyl(V(s * 0.185, TY, TZ), V(s * 0.145, TY, TZ), 0.036, segs=6 if not hp else 16, region=STEEL)
    return P


def shield(hp, wear):
    P = Part("shield", hp, TRUNNION)
    front = rect_pts((-0.28, 0.28, 0.05, 0.12), TZ - 0.13, (-0.24, 0.24, 0.0, 0.05), TZ + 0.12)
    P.hexa(front, SLAG, roles={"K": IRON, "F": (SLAG, True)}, ch=0.02, flat_bottom=False, panel=0.26, bolts=0.06, drop_bottom=False)
    if hp:
        for x in (-0.20, 0.20):
            P.plate([V(x - 0.02, 0.122, TZ - 0.12), V(x + 0.02, 0.122, TZ - 0.12), V(x + 0.012, 0.072, TZ + 0.10), V(x - 0.028, 0.072, TZ + 0.10)], 0.004, LIME, V(0, 1, 0), ch=0.0)
    P.cyl(V(0.0, 0.07, TZ), V(0.0, 0.10, TZ), 0.095, segs=10 if not hp else 28, region=STEEL)
    P.hexa(rect_pts((-0.25, 0.25, 0.0, 0.045), TZ + 0.115, (-0.23, 0.23, -0.20, 0.02), TZ + 0.165), SLAG, roles={"T": (SLAG, True), "F": LIME, "K": IRON, "L": SLAG, "R": SLAG}, ch=0.018, flat_bottom=False, bolts=0.06, drop_bottom=False)
    if hp:
        for f in list(P.bm.faces):
            if f.is_valid and f[P.team] > 0.5 and f.normal.z > 0.9 and f.calc_area() > 0.05:
                cells = P.split_grid(f, [0, 0.06, 0.94, 1], [0, 0.08, 0.92, 1])
                P.recess([cells[(1, 1)]], 0.004, 0.004)
    if wear == 25:
        P.rotate("Y", 5.0)
        P.shift(V(0, 0, -0.012))
    if wear == 0:
        P.rotate("Y", 17.0)
        P.rotate("Z", 6.0)
        P.shift(V(0.03, 0.0, -0.10))
    return P


def barrel(hp, wear):
    P = Part("barrel", hp, TRUNNION)
    sg = 8 if not hp else 28
    P.hexa(box_pts(-0.075, 0.075, -0.34, -0.04, TZ - 0.065, TZ + 0.075), IRON, ch=0.012, flat_bottom=False, bolts=0.05, drop_bottom=False)
    end = 0.40 if wear == 0 else 0.84
    P.cyl(V(0, -0.04, TZ), V(0, 0.10, TZ), 0.064, segs=sg, region=OXIDE)
    P.cyl(V(0, 0.10, TZ), V(0, min(end, 0.84), TZ), 0.040, segs=sg, region=IRON)
    if wear:
        P.cyl(V(0, 0.34, TZ), V(0, 0.50, TZ), 0.058, segs=sg, region=SLAG)
        P.cyl(V(0, 0.56, TZ), V(0, 0.62, TZ), 0.050, segs=sg, region=OXIDE)
    if hp:
        for y in (0.16, 0.24, 0.70):
            P.cyl(V(0, y, TZ), V(0, y + 0.012, TZ), 0.048, segs=sg, region=STEEL)
        for k in range(6):
            ang = k * math.pi / 3
            P.cyl(V(0.07 * math.cos(ang), -0.03, TZ + 0.07 * math.sin(ang)), V(0.07 * math.cos(ang), 0.03, TZ + 0.07 * math.sin(ang)), 0.008, segs=6, region=STEEL)
    if wear:
        P.hexa(box_pts(-0.045, 0.045, 0.80, 0.93, TZ - 0.045, TZ + 0.045), OXIDE, ch=0.0, flat_bottom=False, drop_bottom=False)
        for y in (0.80, 0.855, 0.91):
            P.hexa(box_pts(-0.075, 0.075, y, y + 0.03, TZ - 0.075, TZ + 0.075), IRON, roles={"F": STEEL}, ch=0.008, flat_bottom=False, drop_bottom=False)
    return P


BROKEN_HINGE = Vector((0.10, 0.44, 0.07))
BROKEN_TURN, BROKEN_SHIFT = -14.0, V(0.0, 0.01, 0.0)
BROKEN_MUZZLE = Vector((0.10, 0.92, 0.07))


def broken_tip_position():
    turn = Matrix.Rotation(math.radians(BROKEN_TURN), 4, "Z")
    return BROKEN_HINGE + turn @ (BROKEN_MUZZLE - BROKEN_HINGE) + BROKEN_SHIFT


def barrel_tip(hp, wear):
    P = Part("barrel_tip", hp, (0.0, 0.62, 0.07))
    sg = 8 if not hp else 28
    P.cyl(V(0.10, 0.44, 0.07), V(0.10, 0.80, 0.07), 0.040, segs=sg, region=IRON)
    P.hexa(box_pts(0.038, 0.162, 0.80, 0.92, 0.008, 0.132), OXIDE, ch=0.012, flat_bottom=False, drop_bottom=False)
    P.rotate("Z", BROKEN_TURN, BROKEN_HINGE)
    P.shift(BROKEN_SHIFT)
    return P


def outrigger(hp, tag, side, hy, wear):
    P = Part(f"outrigger_{tag}", hp, (side * 0.494, hy, 0.43))
    xa, xb = sorted((side * 0.472, side * 0.518))
    P.hexa(box_pts(xa, xb, hy - 0.035, hy + 0.035, 0.43 - 0.35, 0.47), OXIDE, roles={"L": IRON, "R": IRON}, ch=0.0, flat_bottom=False, bolts=0.05, drop_bottom=False)
    pad = sorted((side * 0.436, side * 0.54))
    P.hexa(box_pts(pad[0], pad[1], hy - 0.07, hy + 0.07, 0.0, 0.035), SLAB, ch=0.0, flat_bottom=True, bolts=0.05)
    P.hexa(box_pts(xa - 0.004, xb + 0.004, hy - 0.05, hy + 0.05, 0.40, 0.50), IRON, ch=0.0, flat_bottom=False, bolts=0.05, drop_bottom=False)
    if hp:
        P.cyl(V(side * 0.494, hy - 0.06, 0.45), V(side * 0.494, hy + 0.06, 0.45), 0.016, segs=10, region=STEEL)
    return P


def fold_degrees(hy):
    return -90 if hy > 0 else 90


def pose_outrigger(P, side, hy, state):
    h = Vector((side * 0.494, hy, 0.43))
    fold = fold_degrees(hy)
    if state == "stowed":
        P.rotate_axis((1, 0, 0), fold, h)
    elif state == "half":
        P.rotate_axis((1, 0, 0), fold * 0.45, h)
    elif state == "loose":
        P.rotate_axis((1, 0, 0), fold * 0.12, h)
        P.shift(V(0.0, 0.0, 0.012))


def spade(hp, wear):
    P = Part("spade", hp, SPADE_HINGE)
    y0, y1 = SPADE_HINGE.y - 0.045, SPADE_HINGE.y
    P.hexa(box_pts(-0.30, 0.30, y0, y1, 0.14, 0.54), SLAB, roles={"K": SLAB, "F": IRON}, ch=0.02, flat_bottom=False, panel=0.24, bolts=0.07, drop_bottom=False)
    for x in (-0.22, 0.0, 0.22):
        P.hexa(box_pts(x - 0.025, x + 0.025, y0 - 0.025, y0, 0.18, 0.50), IRON, ch=0.0, flat_bottom=False, drop_bottom=False)
    P.hexa(box_pts(-0.32, 0.32, y0 - 0.03, y0 + 0.01, 0.10, 0.145), OXIDE, ch=0.0, flat_bottom=False, bolts=0.06, drop_bottom=False)
    if hp:
        for x in (-0.22, 0.0, 0.22):
            P.plate([V(x - 0.012, y0 - 0.026, 0.20), V(x + 0.012, y0 - 0.026, 0.20), V(x + 0.032, y0 - 0.026, 0.48), V(x - 0.032, y0 - 0.026, 0.48)], 0.003, LIME, V(0, -1, 0), ch=0.0)
    return P


def pose_spade(P, state):
    h = SPADE_HINGE
    if state == "loose":
        P.rotate_axis((1, 0, 0), 14, h)
        P.shift(V(0.012, 0, 0))
    elif state == "drag":
        P.rotate_axis((1, 0, 0), 17, h)
        P.rotate_axis((0, 0, 1), 5, h)


def exhaust(hp, wear):
    P = Part("exhaust", hp)
    P.hexa(box_pts(-0.32, -0.20, -0.20, -0.06, 0.32, 0.41), IRON, roles={"T": SLAG}, ch=0.0, flat_bottom=True, bolts=0.05)
    P.cyl(V(-0.29, -0.13, 0.41), V(-0.29, -0.13, 0.49 if wear > 25 else 0.45), 0.03, segs=6, region=IRON, caps=False)
    P.cyl(V(-0.29, -0.13, 0.49 if wear > 25 else 0.45), V(-0.29, -0.13, 0.505 if wear > 25 else 0.46), 0.038, segs=6, region=OXIDE)
    return P


def group_matrix(elev):
    return Matrix.Translation(TRUNNION) @ Matrix.Rotation(math.radians(elev), 4, "X") @ Matrix.Translation(-TRUNNION)


def outrigger_state(wear, tag):
    if wear == 60 and tag == "FL":
        return "loose"
    if wear == 25:
        return {"FL": "half", "BR": "loose"}.get(tag, "stowed")
    return "loose" if wear == 0 else "stowed"


def anchors_for(wear, elev):
    m = group_matrix(elev)
    tip = broken_tip_position() if wear == 0 else m @ Vector((0.0, 0.94, TZ))
    anchors = {"anchor_muzzle": tip, "anchor_exhaust": V(-0.29, -0.13, 0.51 if wear > 25 else 0.47), "anchor_spade_dust": V(0.0, -0.82, 0.04)}
    if wear == 25:
        anchors.update(smoke_cradle=m @ V(0.0, 0.0, 0.70), smoke_bin=V(0.02, -0.36, 0.66), smoke_hull=V(0.30, 0.30, 0.30))
    if wear == 0:
        anchors.update(smoke_cradle=m @ V(0.0, 0.0, 0.70), smoke_bin=V(0.04, -0.36, 0.64))
    return anchors


def build(hp, wear):
    parts = [hull(hp, wear), bin_(hp, wear), hatch(hp, wear), exhaust(hp, wear), trav_lock(hp, wear)]
    for s in (-1, 1):
        parts += [track(hp, s, wear), skirt(hp, s, wear), skirt_row(hp, s, wear), cheek(hp, s, wear)]
    elev = {100: 0.0, 60: 0.0, 25: -3.5, 0: -9.0}[wear]
    group = [cradle(hp, wear), shield(hp, wear), barrel(hp, wear)]
    for p in group:
        p.transform(group_matrix(elev))
    parts += group
    if wear == 0:
        parts.append(barrel_tip(hp, wear))
    spd = spade(hp, wear)
    pose_spade(spd, {100: "stowed", 60: "loose", 25: "drag", 0: "drag"}[wear])
    parts.append(spd)
    for tag, s, hy in OUTRIGGERS:
        if wear == 0 and tag in ("FR", "BL"):
            continue
        o = outrigger(hp, tag, s, hy, wear)
        pose_outrigger(o, s, hy, outrigger_state(wear, tag))
        parts.append(o)
    parts = [p for p in parts if p is not None]
    for i, p in enumerate(parts):
        p.finish(i)
    return parts, anchors_for(wear, elev)
