"""Meridian Lifter geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns (parts, anchors). World space, +Y forward, z up, tiles; the landed pose (legs down,
cradle hooks open) with the pad soles at z 0. Reuses the Part kit of harvester_geo; every finished part is
rebuilt in canonical element order by Part.finish. Face layers: region (palette id), team (TEAM mask), part (index).

Layout: a long keel spine with a sloped prow and a stern glacis, overlapped dorsal shells (beetle elytra) and a
raised bridge, four square cast lift housings on the corners with a notch between each fore and aft pair, one
three-blade rotor per bore, four cradle hooks under the housings and four landing legs.
"""

import math

import bmesh
from mathutils import Matrix, Vector

from harvester_geo import GLASS, IRON, LIME, OXIDE, SCORCH, SLAB, SLAG, STEEL, TEAM, Part, V, box_pts, hsh, lerp, rect_pts

DUCT_X, DUCT_Y = 0.60, 0.41
HB, HT = 0.31, 0.27
SHOULDER = 0.03
Z_BOT, Z_TOP, Z_COL, Z_LIP = 0.16, 0.42, 0.44, 0.414
RC0, RC1, RB = 0.228, 0.218, 0.172
ROTOR_Z = 0.372
ANG = [math.radians(45 + 30 * k) for k in range(12)]
TAGS = {"FL": (-1, 1), "FR": (1, 1), "BL": (-1, -1), "BR": (1, -1)}
SPINE_HALF = 0.355
HOOK_X = 0.56
LEG_X, LEG_Y = 0.78, 0.43
PROW_Y0, STERN_Y1 = 0.72, -0.72


def sq_pt(h, a):
    c, s = math.cos(a), math.sin(a)
    m = max(abs(c), abs(s))
    return h * c / m, h * s / m


def half_at(z):
    return lerp(HB, HT, (z - Z_BOT) / (Z_TOP - SHOULDER - Z_BOT))


def quad(P, vs, region, hint, team=False):
    n = Vector()
    for i in range(len(vs)):
        a, b = vs[i].co, vs[(i + 1) % len(vs)].co
        n += Vector((((a.y - b.y) * (a.z + b.z)), ((a.z - b.z) * (a.x + b.x)), ((a.x - b.x) * (a.y + b.y))))
    if n.dot(hint) < 0:
        vs = vs[::-1]
    return P.face(vs, region, team)


def bevel_hard(P, width, min_deg=55):
    bm = P.bm
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(min_deg)]
    if not edges:
        return
    res = bmesh.ops.bevel(bm, geom=edges, offset=width, offset_type="OFFSET", segments=3, profile=0.6, affect="EDGES")
    made = res["faces"]
    for f in made:
        nb = next((n for e in f.edges for n in e.link_faces if n is not f and n.is_valid and n not in made), None)
        if nb is not None:
            f[P.reg], f[P.team] = nb[P.reg], nb[P.team]


def open_cyl(P, p0, p1, r0, r1=None, segs=8, region=IRON):
    fs = P.cyl(p0, p1, r0, r1, segs, region, True)
    bmesh.ops.delete(P.bm, geom=[fs[-2]], context="FACES_ONLY")
    return fs


def square_ring(P, cx, cy, half, z):
    return [P.bm.verts.new((cx + x, cy + y, z)) for x, y in (sq_pt(half, a) for a in ANG)]


def round_ring(P, cx, cy, r, z):
    return [P.bm.verts.new((cx + r * math.cos(a), cy + r * math.sin(a), z)) for a in ANG]


def duct_shell(P, cx, cy):
    """The cast housing: square body, flat top, raised collar, sloped TEAM lip into a round bore, underside."""
    shoulder, top = square_ring(P, cx, cy, HT - SHOULDER, Z_TOP), square_ring(P, cx, cy, HT, Z_TOP - SHOULDER)
    bot = square_ring(P, cx, cy, HB, Z_BOT)
    cb, ct = round_ring(P, cx, cy, RC0, Z_TOP), round_ring(P, cx, cy, RC1, Z_COL)
    lip, floor = round_ring(P, cx, cy, RB, Z_LIP), round_ring(P, cx, cy, RB, Z_BOT)
    up = V(0, 0, 1)
    for k in range(12):
        k2 = (k + 1) % 12
        mid = (shoulder[k].co + shoulder[k2].co) / 2
        out = V(mid.x - cx, mid.y - cy, 0)
        quad(P, [shoulder[k], shoulder[k2], cb[k2], cb[k]], SLAB, up)
        quad(P, [shoulder[k], shoulder[k2], top[k2], top[k]], SLAG, V(out.x, out.y, 1.0))
        quad(P, [cb[k], cb[k2], ct[k2], ct[k]], IRON, V(out.x, out.y, 0.3))
        quad(P, [ct[k], ct[k2], lip[k2], lip[k]], TEAM, V(-out.x * 0.5, -out.y * 0.5, 1.0), team=True)
        quad(P, [lip[k], lip[k2], floor[k2], floor[k]], IRON, V(-out.x, -out.y, 0))
        quad(P, [bot[k], bot[k2], floor[k2], floor[k]], IRON, V(0, 0, -1))
        quad(P, [top[k], top[k2], bot[k2], bot[k]], IRON, V(out.x, out.y, 0.05))


def duct_details(P, cx, cy):
    bevel_hard(P, 0.006)
    for f in list(P.bm.faces):
        if f.is_valid and abs(f.normal.z) < 0.5 and f.calc_area() > 0.035 and len(f.verts) == 4 and f[P.reg] == IRON:
            P.panelize(f, 0.2)
    for sx, sy in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        P.bolt(V(cx + sx * 0.215, cy + sy * 0.215, Z_TOP), V(0, 0, 1), 0.0085, 0.006)


def duct(hp, tag, wear):
    sx, sy = TAGS[tag]
    cx, cy = sx * DUCT_X, sy * DUCT_Y
    P = Part(f"duct_{tag}", hp, (cx, cy, 0.30))
    duct_shell(P, cx, cy)
    if hp:
        duct_details(P, cx, cy)
    for dx, dy in ((0.19, 0.016),):
        P.hexa(box_pts(cx - dx, cx + dx, cy - dy, cy + dy, 0.30, 0.322), IRON, ch=0.0, flat_bottom=False)
    return P


def wall_pt(tag, u, z):
    """A point on the outer x wall of a housing; u in [-1, 1] spans the wall."""
    sx, sy = TAGS[tag]
    return V(sx * DUCT_X + sx * half_at(z), sy * DUCT_Y + u * 0.2, z)


def end_pt(tag, u, z):
    sx, sy = TAGS[tag]
    return V(sx * DUCT_X + u * 0.2, sy * DUCT_Y + sy * half_at(z), z)


def cladding(hp, tag, wear):
    sx, sy = TAGS[tag]
    P = Part(f"clad_{tag}", hp, (sx * 0.89, sy * DUCT_Y, 0.30))
    z0, z1 = 0.19, 0.385
    pts = [wall_pt(tag, -1, z0), wall_pt(tag, 1, z0), wall_pt(tag, 1, z1), wall_pt(tag, -1, z1)]
    P.plate(pts, 0.026, SLAG, V(sx, 0, 0.1), ch=0.0, roles={"B": IRON}, panel=0.0, bolts=0.07)
    if hp:
        for v in (-0.5, 0.0, 0.5):
            c = [wall_pt(tag, v - 0.17, 0.205), wall_pt(tag, v, 0.205), wall_pt(tag, v + 0.17, 0.385), wall_pt(tag, v, 0.385)]
            P.plate([p + V(sx * 0.026, 0, 0) for p in c], 0.003, LIME, V(sx, 0, 0), ch=0.0)
    return P


def vent(hp, tag, wear):
    sx, sy = TAGS[tag]
    P = Part(f"vent_{tag}", hp, (sx * DUCT_X, sy * (DUCT_Y + HB), 0.28))
    z0, z1 = 0.21, 0.37
    pts = [end_pt(tag, -1, z0), end_pt(tag, 1, z0), end_pt(tag, 1, z1), end_pt(tag, -1, z1)]
    faces = P.plate(pts, 0.022, IRON, V(0, sy, 0.1), ch=0.0, panel=0.0, bolts=0.0)
    if hp:
        P.slots(faces["T"], 5, 0.006, SCORCH, u=(0.12, 0.88), v=(0.14, 0.86))
    return P


def blade_pts(r0, r1, wr, wt, z0, z1):
    return [V(r0, -wr, z0), V(r1, -wt, z0), V(r1, wt, z0), V(r0, wr, z0),
            V(r0, -wr, z1), V(r1, -wt, z1), V(r1, wt, z1), V(r0, wr, z1)]


def pitched(cx, cy, angle, bend):
    zc = ROTOR_Z + 0.006
    m = (Matrix.Translation((cx, cy, 0)) @ Matrix.Rotation(angle, 4, "Z") @ Matrix.Translation((0, 0, zc))
         @ Matrix.Rotation(math.radians(14), 4, "X") @ Matrix.Translation((0, 0, -zc)))
    if bend:
        m = m @ Matrix.Translation((0.11, 0, zc)) @ Matrix.Rotation(math.radians(bend), 4, "Y") @ Matrix.Translation((-0.11, 0, -zc))
    return m


def rotor(hp, tag, wear, phase=0.0, missing=(), bent=None):
    sx, sy = TAGS[tag]
    cx, cy = sx * DUCT_X, sy * DUCT_Y
    P = Part(f"rotor_{tag}", hp, (cx, cy, ROTOR_Z))
    open_cyl(P, V(cx, cy, ROTOR_Z - 0.004), V(cx, cy, ROTOR_Z + 0.028), 0.062, 0.05, 16 if hp else 8, STEEL if hp else IRON)
    bent = bent or {}
    for i in range(3):
        if i in missing:
            continue
        m = pitched(cx, cy, phase + i * 2 * math.pi / 3, bent.get(i, 0.0))
        pts = [m @ p for p in blade_pts(0.05, 0.17, 0.056, 0.03, ROTOR_Z, ROTOR_Z + 0.012)]
        P.hexa(pts, IRON, roles={"B": IRON}, ch=0.0, flat_bottom=False)
        if hp:
            tip = [m @ p for p in blade_pts(0.13, 0.17, 0.04, 0.03, ROTOR_Z + 0.012, ROTOR_Z + 0.0155)]
            P.hexa(tip, LIME, ch=0.0, flat_bottom=False)
    return P


def hull(hp, wear):
    P = Part("hull", hp, (0.0, 0.0, 0.26))
    body = rect_pts((-SPINE_HALF, SPINE_HALF, -0.50, 0.46), 0.20, (-0.33, 0.33, -0.50, 0.46), 0.36)
    P.hexa(body, IRON, roles={"F": SLAG, "K": SLAG, "B": IRON, "L": IRON, "R": IRON}, ch=0.0, panel=0.22, bolts=0.07, drop_bottom=False)
    for s in (-1, 1):
        x = sorted((s * (SPINE_HALF - 0.01), s * 0.45))
        P.hexa(box_pts(x[0], x[1], -0.10, 0.10, 0.22, 0.335), IRON, roles={"T": SLAG}, ch=0.0, bolts=0.06)
    return P


def prow_y(z):
    return PROW_Y0 - 0.75 * (z - 0.20)


def prow(hp, wear):
    P = Part("prow", hp, (0.0, 0.58, 0.28))
    pts = rect_pts((-SPINE_HALF, SPINE_HALF, 0.46, PROW_Y0), 0.20, (-0.30, 0.30, 0.46, prow_y(0.36)), 0.36)
    P.hexa(pts, SLAG, roles={"B": IRON, "L": IRON, "R": IRON, "T": IRON}, ch=0.014, panel=0.2, bolts=0.06, drop_bottom=False)
    if hp:
        for k in range(4):
            x = -0.2 + k * 0.133
            q = [V(x - 0.03, prow_y(0.22), 0.22), V(x + 0.01, prow_y(0.22), 0.22), V(x + 0.05, prow_y(0.32), 0.32), V(x + 0.01, prow_y(0.32), 0.32)]
            P.plate(q, 0.003, LIME, V(0, 1, 0.8), ch=0.0)
    return P


def stern_y(z):
    return STERN_Y1 + 0.75 * (z - 0.20)


def stern_pt(u, v):
    z = lerp(0.225, 0.34, v)
    return V(lerp(-0.17, 0.17, u), stern_y(z), z)


def stern(hp, wear):
    P = Part("stern", hp, (0.0, -0.60, 0.28))
    pts = rect_pts((-SPINE_HALF, SPINE_HALF, STERN_Y1, -0.50), 0.20, (-0.30, 0.30, stern_y(0.36), -0.50), 0.36)
    P.hexa(pts, IRON, roles={"K": SLAG, "B": IRON, "L": IRON, "R": IRON, "T": IRON}, ch=0.014, panel=0.2, bolts=0.06, drop_bottom=False)
    return P


def team_panel(P, us, vs):
    for f in list(P.bm.faces):
        if f.is_valid and f[P.team] > 0.5 and f.calc_area() > 0.03:
            P.bolt_ring(f, 0.1, inset=0.017, r=0.0065)
            cells = P.split_grid(f, us, vs)
            P.recess([cells[(1, 1)]], 0.004, 0.004)
            P.recess([cells[(i, j)] for (i, j) in cells if (i, j) != (1, 1)], 0.0, 0.0)


def stern_plate(hp, wear):
    P = Part("stern_plate", hp, (0.0, -0.62, 0.30))
    q = [stern_pt(0, 0.20), stern_pt(1, 0.20), stern_pt(1, 0.86), stern_pt(0, 0.86)]
    P.plate(q, 0.026, SLAG, V(0, -1, 0.7), ch=0.0, roles={"T": (TEAM, True), "B": IRON}, panel=0.0)
    if hp:
        team_panel(P, [0, 0.07, 0.93, 1], [0, 0.10, 0.90, 1])
    return P


def elytron_aft(hp, wear):
    P = Part("elytron_aft", hp, (0.0, -0.30, 0.38))
    pts = rect_pts((-0.31, 0.31, -0.52, -0.06), 0.355, (-0.22, 0.22, -0.48, -0.12), 0.418)
    P.hexa(pts, SLAG, roles={"T": SLAB, "B": IRON, "F": IRON}, ch=0.0, panel=0.2, bolts=0.06)
    return P


def deck_plate(hp, wear):
    P = Part("deck_plate", hp, (0.0, -0.30, 0.418))
    P.hexa(box_pts(-0.15, 0.15, -0.46, -0.16, 0.418, 0.43), SLAG, roles={"T": (TEAM, True)}, ch=0.0, flat_bottom=False)
    if hp:
        team_panel(P, [0, 0.07, 0.93, 1], [0, 0.05, 0.95, 1])
    return P


def mid_front_y(z):
    return 0.14 - 0.02 * (z - 0.355) / 0.035


def elytron_mid(hp, wear):
    P = Part("elytron_mid", hp, (0.0, 0.0, 0.37))
    pts = rect_pts((-0.30, 0.30, -0.12, 0.14), 0.355, (-0.22, 0.22, -0.10, 0.12), 0.39)
    P.hexa(pts, SLAG, roles={"T": SLAB, "B": IRON}, ch=0.0, panel=0.2, bolts=0.06)
    if hp:
        for k in range(4):
            x = -0.15 + k * 0.1
            q = [V(x - 0.03, mid_front_y(0.36), 0.36), V(x + 0.01, mid_front_y(0.36), 0.36),
                 V(x + 0.03, mid_front_y(0.385), 0.385), V(x - 0.01, mid_front_y(0.385), 0.385)]
            P.plate(q, 0.003, LIME, V(0, 1, 0.3), ch=0.0)
    return P


def bridge(hp, wear):
    P = Part("bridge", hp, (0.0, 0.30, 0.40))
    pts = rect_pts((-0.24, 0.24, 0.16, 0.46), 0.355, (-0.19, 0.19, 0.22, 0.40), 0.50)
    faces = P.hexa(pts, SLAG, roles={"T": IRON, "B": IRON}, ch=0.0, panel=0.0, bolts=0.0)
    if hp:
        front = faces["F"]
        P.bolt_ring(front, 0.1, inset=0.017, r=0.0065)
        cells = P.split_grid(front, [0, 0.12, 0.88, 1], [0, 0.45, 0.82, 1])
        P.recess([cells[(1, 1)]], 0.01, 0.006, GLASS)
    return P


def frame_ribs(hp, wear, partial=False):
    P = Part("frame_ribs", hp, (0.0, -0.30, 0.38))
    ys = (-0.42, -0.30, -0.18) if partial else (-0.46, -0.36, -0.26, -0.16, -0.06)
    for y in ys:
        P.hexa(box_pts(-0.26, 0.26, y - 0.018, y + 0.018, 0.355, 0.40), OXIDE, ch=0.0, bolts=0.05)
    for x in (-0.22, 0.22):
        P.hexa(box_pts(x - 0.015, x + 0.015, -0.48, -0.08, 0.355, 0.385), IRON, ch=0.0)
    return P


def stack(hp, wear, tilt=0.0):
    P = Part("stack", hp, (0.0, -0.40, 0.40))
    segs = 12 if hp else 6
    for s in (-1, 1):
        top = 0.48 if wear > 25 else (0.46 if s < 0 else 0.0)
        if top == 0.0:
            continue
        n0 = len(P.bm.verts)
        open_cyl(P, V(s * 0.23, -0.40, 0.40), V(s * 0.23, -0.40, top - 0.012), 0.032, segs=segs, region=IRON)
        open_cyl(P, V(s * 0.23, -0.40, top - 0.012), V(s * 0.23, -0.40, top), 0.04, 0.038, segs, OXIDE)
        if tilt and s > 0:
            bmesh.ops.rotate(P.bm, cent=V(s * 0.23, -0.40, 0.40), matrix=Matrix.Rotation(math.radians(tilt), 3, "Y"), verts=P.bm.verts[n0:])
    return P


def hook(hp, tag, wear):
    sx, sy = TAGS[tag]
    y = sy * DUCT_Y
    P = Part(f"hook_{tag}", hp, (sx * HOOK_X, y, Z_BOT))
    arm = sorted((sx * (HOOK_X - 0.02), sx * (HOOK_X + 0.02)))
    P.hexa(box_pts(arm[0], arm[1], y - 0.08, y + 0.08, 0.045, Z_BOT + 0.01), IRON, ch=0.0, bolts=0.05)
    toe = sorted((sx * (HOOK_X - 0.13), sx * (HOOK_X + 0.02)))
    P.hexa(box_pts(toe[0], toe[1], y - 0.08, y + 0.08, 0.045, 0.085), IRON, ch=0.0, flat_bottom=False)
    return P


def cradle(hp, side, wear):
    P = Part("cradle_L" if side < 0 else "cradle_R", hp, (side * HOOK_X, 0.0, Z_BOT))
    x = sorted((side * (HOOK_X - 0.025), side * (HOOK_X + 0.025)))
    P.hexa(box_pts(x[0], x[1], -DUCT_Y - 0.08, DUCT_Y + 0.08, 0.115, Z_BOT), IRON, ch=0.0, bolts=0.05)
    return P


def leg(hp, tag, wear):
    sx, sy = TAGS[tag]
    hx, hy = sx * LEG_X, sy * LEG_Y
    P = Part(f"leg_{tag}", hp, (hx, hy, Z_BOT))
    off = sx * 0.03
    pts = rect_pts((hx + off - 0.04, hx + off + 0.04, hy - 0.04, hy + 0.04), 0.03, (hx - 0.05, hx + 0.05, hy - 0.05, hy + 0.05), Z_BOT)
    P.hexa(pts, IRON, roles={"T": IRON}, ch=0.0, bolts=0.05)
    P.hexa(box_pts(hx + off - 0.09, hx + off + 0.09, hy - 0.10, hy + 0.10, 0.0, 0.032), IRON, ch=0.012 if hp else 0.0, bolts=0.06)
    return P


def debris(hp, wear):
    P = Part("debris", hp, (0.0, 0.0, 0.0))
    P.hexa([V(0.46, -0.09, 0.0), V(0.78, -0.12, 0.0), V(0.80, 0.10, 0.0), V(0.44, 0.08, 0.0),
            V(0.46, -0.09, 0.035), V(0.78, -0.12, 0.05), V(0.80, 0.10, 0.03), V(0.44, 0.08, 0.035)], SLAG, ch=0.01)
    return P


STATE = {
    100: {},
    60: {"clad_gone": ("BL",), "bent": {"FR": {1: 38}}, "hook": {"FL": -10}, "leg_splay": {"BR": 9}, "stern_hang": 11.0,
         "deck_yaw": 4.0, "stack_tilt": 12.0, "end_tilt": {"BR": 11, "FL": 8}, "clad_hang": {"FR": 7}},
    25: {"clad_gone": ("FL", "BL", "BR"), "missing": {"FL": (1,), "BL": (0, 1, 2)}, "bent": {"FR": {2: 55}, "BR": {0: -40}},
         "hook": {"FL": -11, "BR": 20}, "hook_gone": ("BL",), "leg_splay": {"BR": 20, "FL": -7}, "stern_hang": 18.0,
         "end_gone": ("FL",), "end_tilt": {"BL": 12, "FR": 9}, "clad_hang": {"FR": 9}, "side_roll": {-1: 6.0}, "side_yaw": {-1: 2.0},
         "no_deck": True, "stack_tilt": 22.0},
    0: {"clad_gone": ("FL", "BL", "BR", "FR"), "missing": {"FL": (1,), "BL": (0, 1, 2), "BR": (2,)}, "bent": {"BR": {0: -60, 1: 50}},
        "hook_gone": ("BL", "FR", "FL", "BR"), "leg_splay": {"BR": 35, "FL": 25}, "stern_hang": 30.0, "end_gone": ("FL", "BR"),
        "end_tilt": {"BL": 14}, "side_roll": {-1: 7.0, 1: 3.0}, "side_yaw": {-1: 2.0, 1: -1.0}, "no_deck": True, "stack_tilt": 34.0,
        "leg_gone": ("FR", "BL"), "sink": 0.14},
}


def xform(parts, pred, m):
    for p in parts:
        if pred(p):
            p.transform(m)
            p.pivot = m @ p.pivot


def rot_about(axis, deg, origin):
    o = Vector(origin)
    return Matrix.Translation(o) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-o)


def tagged(p):
    suffix = p.name.split("_")[-1]
    return suffix if suffix in TAGS else None


def corner_parts(hp, wear, tag, st):
    parts = [duct(hp, tag, wear)]
    if tag not in st.get("clad_gone", ()) or tag in st.get("clad_hang", {}):
        parts.append(cladding(hp, tag, wear))
    if tag not in st.get("end_gone", ()):
        parts.append(vent(hp, tag, wear))
    phase = hsh(ord(tag[0]), ord(tag[1])) * math.pi * 2 / 3
    parts.append(rotor(hp, tag, wear, phase, st.get("missing", {}).get(tag, ()), st.get("bent", {}).get(tag)))
    if tag not in st.get("hook_gone", ()):
        parts.append(hook(hp, tag, wear))
    if tag not in st.get("leg_gone", ()):
        parts.append(leg(hp, tag, wear))
    return parts


def spine_parts(hp, wear, st):
    parts = [hull(hp, wear), prow(hp, wear), stern(hp, wear), stern_plate(hp, wear), bridge(hp, wear), elytron_mid(hp, wear),
             stack(hp, wear, st.get("stack_tilt", 0.0)), cradle(hp, -1, wear), cradle(hp, 1, wear)]
    if st.get("no_deck"):
        parts.append(frame_ribs(hp, wear, wear == 0))
    else:
        parts += [elytron_aft(hp, wear), deck_plate(hp, wear)]
    return parts


def damage(parts, st):
    for tag, deg in st.get("hook", {}).items():
        sx, sy = TAGS[tag]
        xform(parts, lambda p, t=tag: p.name == f"hook_{t}", rot_about((0, 1, 0), deg * sx, (sx * HOOK_X, sy * DUCT_Y, Z_BOT)))
    for tag, deg in st.get("leg_splay", {}).items():
        sx, sy = TAGS[tag]
        xform(parts, lambda p, t=tag: p.name == f"leg_{t}", rot_about((0, 1, 0), deg * sx, (sx * LEG_X, sy * LEG_Y, Z_BOT)))
    for tag, deg in st.get("end_tilt", {}).items():
        sx, sy = TAGS[tag]
        xform(parts, lambda p, t=tag: p.name == f"vent_{t}", rot_about((1, 0, 0), -deg * sy, (sx * DUCT_X, sy * (DUCT_Y + half_at(0.21)), 0.21)))
    for tag, deg in st.get("clad_hang", {}).items():
        sx, sy = TAGS[tag]
        xform(parts, lambda p, t=tag: p.name == f"clad_{t}", rot_about((0, 1, 0), deg * sx, (sx * (DUCT_X + half_at(0.19)), sy * DUCT_Y, 0.19)))
    if st.get("stern_hang"):
        xform(parts, lambda p: p.name == "stern_plate", rot_about((1, 0, 0), -st["stern_hang"], (0.0, -0.70, 0.26)) @ Matrix.Translation((0.02, 0, 0)))
    if st.get("deck_yaw"):
        xform(parts, lambda p: p.name == "deck_plate", rot_about((0, 0, 1), st["deck_yaw"], (0, -0.30, 0.42)) @ Matrix.Translation((0.012, 0, 0)))
    for side in (-1, 1):
        m = side_matrix(st, side)
        xform(parts, lambda p, s=side: p.side == s, m)


def side_matrix(st, side):
    """Yaw then roll of everything on one side of the spine."""
    m = Matrix.Identity(4)
    if side in st.get("side_yaw", {}):
        m = rot_about((0, 0, 1), st["side_yaw"][side], (side * DUCT_X, 0, 0.3)) @ m
    if side in st.get("side_roll", {}):
        m = rot_about((0, 1, 0), -st["side_roll"][side] * side, (side * 0.90, 0, 0.15)) @ m
    return m


def effect_anchors(wear, st):
    """Anchors on the geometry that exists in this state, moved with the parts they sit on."""
    anchors = {f"anchor_downwash_{t}": (V(sx * DUCT_X, sy * DUCT_Y, 0.10), sx) for t, (sx, sy) in TAGS.items()}
    anchors["anchor_exhaust_L"] = (V(-0.23, -0.40, 0.46 if wear <= 25 else 0.48), -1)
    if wear > 25:
        tilt = rot_about((0, 1, 0), st.get("stack_tilt", 0.0), (0.23, -0.40, 0.40))
        anchors["anchor_exhaust_R"] = (tilt @ V(0.23, -0.40, 0.48), 1)
    if wear <= 25:
        anchors.update(smoke_housing=(V(-0.60, 0.41, 0.44), -1), smoke_spine=(V(0.0, -0.1, 0.40), 0), smoke_stern=(V(0.2, -0.62, 0.36), 0))
    return {k: side_matrix(st, side) @ v for k, (v, side) in anchors.items()}


def assemble(hp, wear):
    st = STATE[wear]
    parts = spine_parts(hp, wear, st)
    for tag in TAGS:
        parts += corner_parts(hp, wear, tag, st)
    for p in parts:
        tag = tagged(p)
        p.side = TAGS[tag][0] if tag else {"cradle_L": -1, "cradle_R": 1}.get(p.name, 0)
    damage(parts, st)
    anchors = effect_anchors(wear, st)
    if st.get("sink"):
        down = Matrix.Translation((0, 0, -st["sink"]))
        xform(parts, lambda p: not p.name.startswith("leg_"), down)
        anchors = {k: down @ v for k, v in anchors.items()}
        parts.append(debris(hp, wear))
    return parts, anchors


def build(hp, wear):
    parts, anchors = assemble(hp, wear)
    dz = -min(v.co.z for p in parts for v in p.bm.verts)
    for p in parts:
        p.shift((0, 0, dz))
        p.pivot = p.pivot + V(0, 0, dz)
    anchors = {k: v + V(0, 0, dz) for k, v in anchors.items()}
    for i, p in enumerate(parts):
        p.finish(i)
    return parts, anchors
