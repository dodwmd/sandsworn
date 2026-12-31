"""Meridian Lifter geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns (parts, anchors). World space, +Y forward, z up, tiles; the landed pose (legs down, cradle
hooks open) with the pad soles at z 0. Reuses the Part kit of harvester_geo; every finished part is rebuilt in
canonical element order by Part.finish. Face layers: region (palette id), team (TEAM mask), part (index).
Every anchor is stored on the part it sits on (`part.anchors`) and moves with it through `move`. Damage comes from
lifter_states.STATE, which only ever adds to the previous wear state.

Layout: a long keel spine with a sloped prow and a stern glacis, overlapped dorsal shells (beetle elytra) and a
raised bridge, four square cast lift housings on the corners with a notch between each fore and aft pair, one
three-blade rotor per bore, four cradle hooks under the housings and four landing legs.
"""

import math

import bmesh
from mathutils import Matrix, Vector

from harvester_geo import GLASS, IRON, LIME, OXIDE, SCORCH, SLAB, SLAG, STEEL, TEAM, Part, V, box_pts, hsh, lerp, rect_pts
from lifter_states import STATE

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


def duct_shell(P, cx, cy, torn=False):
    """The cast housing: square body, flat top, raised collar, sloped TEAM lip into a round bore, underside.

    A torn lip has half of its TEAM ring burnt to scorch."""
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
        burnt = torn and k < 6
        quad(P, [ct[k], ct[k2], lip[k2], lip[k]], SCORCH if burnt else TEAM, V(-out.x * 0.5, -out.y * 0.5, 1.0), team=not burnt)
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


def duct_anchors(tag, cx, cy, st):
    found = {}
    blades_left = 3 - len(st.get("missing", {}).get(tag, ()))
    if not st.get("no_downwash") and blades_left > 0 and f"rotor_{tag}" not in st.get("gone", ()):
        found[f"anchor_downwash_{tag}"] = V(cx, cy, Z_BOT)
    if st.get("smoke") and tag == "FL":
        found["smoke_housing"] = V(cx, cy, Z_LIP)
    return found


def duct(hp, tag, st):
    sx, sy = TAGS[tag]
    cx, cy = sx * DUCT_X, sy * DUCT_Y
    P = Part(f"duct_{tag}", hp, (cx, cy, 0.30))
    duct_shell(P, cx, cy, tag in st.get("lip_torn", ()))
    if hp:
        duct_details(P, cx, cy)
    P.hexa(box_pts(cx - 0.19, cx + 0.19, cy - 0.016, cy + 0.016, 0.30, 0.322), IRON, ch=0.0, flat_bottom=False)
    P.anchors = duct_anchors(tag, cx, cy, st)
    return P


def wall_pt(tag, u, z):
    """A point on the outer x wall of a housing; u in [-1, 1] spans the wall."""
    sx, sy = TAGS[tag]
    return V(sx * DUCT_X + sx * half_at(z), sy * DUCT_Y + u * 0.2, z)


def end_pt(tag, u, z):
    sx, sy = TAGS[tag]
    return V(sx * DUCT_X + u * 0.2, sy * DUCT_Y + sy * half_at(z), z)


def cladding(hp, tag):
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


def vent(hp, tag):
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


def rotor(hp, tag, st):
    sx, sy = TAGS[tag]
    cx, cy = sx * DUCT_X, sy * DUCT_Y
    phase = hsh(ord(tag[0]), ord(tag[1])) * math.pi * 2 / 3
    missing, bent = st.get("missing", {}).get(tag, ()), st.get("bent", {}).get(tag, {})
    P = Part(f"rotor_{tag}", hp, (cx, cy, ROTOR_Z))
    open_cyl(P, V(cx, cy, ROTOR_Z - 0.004), V(cx, cy, ROTOR_Z + 0.028), 0.062, 0.05, 16 if hp else 8, STEEL if hp else IRON)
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


def hull(hp):
    P = Part("hull", hp, (0.0, 0.0, 0.26))
    body = rect_pts((-SPINE_HALF, SPINE_HALF, -0.50, 0.46), 0.20, (-0.33, 0.33, -0.50, 0.46), 0.36)
    P.hexa(body, IRON, roles={"F": SLAG, "K": SLAG, "B": IRON, "L": IRON, "R": IRON}, ch=0.0, panel=0.22, bolts=0.07, drop_bottom=False)
    for s in (-1, 1):
        x = sorted((s * (SPINE_HALF - 0.01), s * 0.45))
        P.hexa(box_pts(x[0], x[1], -0.10, 0.10, 0.22, 0.335), IRON, roles={"T": SLAG}, ch=0.0, bolts=0.06)
    return P


def prow_y(z):
    return PROW_Y0 - 0.75 * (z - 0.20)


def prow(hp):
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


def stern(hp, st):
    P = Part("stern", hp, (0.0, -0.60, 0.28))
    pts = rect_pts((-SPINE_HALF, SPINE_HALF, STERN_Y1, -0.50), 0.20, (-0.30, 0.30, stern_y(0.36), -0.50), 0.36)
    P.hexa(pts, IRON, roles={"K": SLAG, "B": IRON, "L": IRON, "R": IRON, "T": IRON}, ch=0.014, panel=0.2, bolts=0.06, drop_bottom=False)
    P.anchors = {"smoke_stern": V(0.0, (stern_y(0.36) - 0.50) / 2, 0.36)} if st.get("smoke") else {}
    return P


def team_panel(P, us, vs):
    for f in list(P.bm.faces):
        if f.is_valid and f[P.team] > 0.5 and f.calc_area() > 0.03:
            P.bolt_ring(f, 0.1, inset=0.017, r=0.0065)
            cells = P.split_grid(f, us, vs)
            P.recess([cells[(1, 1)]], 0.004, 0.004)
            P.recess([cells[(i, j)] for (i, j) in cells if (i, j) != (1, 1)], 0.0, 0.0)


def stern_plate(hp):
    P = Part("stern_plate", hp, (0.0, -0.70, 0.26))
    q = [stern_pt(0, 0.20), stern_pt(1, 0.20), stern_pt(1, 0.86), stern_pt(0, 0.86)]
    P.plate(q, 0.026, SLAG, V(0, -1, 0.7), ch=0.0, roles={"T": (TEAM, True), "B": IRON}, panel=0.0)
    if hp:
        team_panel(P, [0, 0.07, 0.93, 1], [0, 0.10, 0.90, 1])
    return P


def elytron_aft(hp):
    P = Part("elytron_aft", hp, (0.0, -0.30, 0.38))
    pts = rect_pts((-0.31, 0.31, -0.52, -0.06), 0.355, (-0.22, 0.22, -0.48, -0.12), 0.418)
    P.hexa(pts, SLAG, roles={"T": SLAB, "B": IRON, "F": IRON}, ch=0.0, panel=0.2, bolts=0.06)
    return P


def deck_plate(hp):
    P = Part("deck_plate", hp, (0.0, -0.30, 0.418))
    P.hexa(box_pts(-0.15, 0.15, -0.46, -0.16, 0.418, 0.43), SLAG, roles={"T": (TEAM, True)}, ch=0.0, flat_bottom=False)
    if hp:
        team_panel(P, [0, 0.07, 0.93, 1], [0, 0.05, 0.95, 1])
    return P


def mid_front_y(z):
    return 0.14 - 0.02 * (z - 0.355) / 0.035


def elytron_mid(hp, st):
    P = Part("elytron_mid", hp, (0.0, 0.0, 0.37))
    pts = rect_pts((-0.30, 0.30, -0.12, 0.14), 0.355, (-0.22, 0.22, -0.10, 0.12), 0.39)
    P.hexa(pts, SLAG, roles={"T": SLAB, "B": IRON}, ch=0.0, panel=0.2, bolts=0.06)
    P.anchors = {"smoke_spine": V(0.0, 0.01, 0.39)} if st.get("smoke") else {}
    if hp:
        for k in range(4):
            x = -0.15 + k * 0.1
            q = [V(x - 0.03, mid_front_y(0.36), 0.36), V(x + 0.01, mid_front_y(0.36), 0.36),
                 V(x + 0.03, mid_front_y(0.385), 0.385), V(x - 0.01, mid_front_y(0.385), 0.385)]
            P.plate(q, 0.003, LIME, V(0, 1, 0.3), ch=0.0)
    return P


def bridge(hp):
    P = Part("bridge", hp, (0.0, 0.30, 0.40))
    pts = rect_pts((-0.24, 0.24, 0.16, 0.46), 0.355, (-0.19, 0.19, 0.22, 0.40), 0.50)
    faces = P.hexa(pts, SLAG, roles={"T": IRON, "B": IRON}, ch=0.0, panel=0.0, bolts=0.0)
    if hp:
        front = faces["F"]
        P.bolt_ring(front, 0.1, inset=0.017, r=0.0065)
        cells = P.split_grid(front, [0, 0.12, 0.88, 1], [0, 0.45, 0.82, 1])
        P.recess([cells[(1, 1)]], 0.01, 0.006, GLASS)
    return P


def frame_ribs(hp, partial=False):
    P = Part("frame_ribs", hp, (0.0, -0.30, 0.38))
    ys = (-0.42, -0.30, -0.18) if partial else (-0.46, -0.36, -0.26, -0.16, -0.06)
    for y in ys:
        P.hexa(box_pts(-0.26, 0.26, y - 0.018, y + 0.018, 0.355, 0.40), OXIDE, ch=0.0, bolts=0.05)
    for x in (-0.22, 0.22):
        P.hexa(box_pts(x - 0.015, x + 0.015, -0.48, -0.08, 0.355, 0.385), IRON, ch=0.0)
    return P


def pipe(P, s, top, tilt, segs):
    base = V(s * 0.23, -0.40, 0.40)
    n0 = len(P.bm.verts)
    open_cyl(P, base, V(base.x, base.y, top - 0.012), 0.032, segs=segs, region=IRON)
    open_cyl(P, V(base.x, base.y, top - 0.012), V(base.x, base.y, top), 0.04, 0.038, segs, OXIDE)
    lean = rot_about((0, 1, 0), tilt * s, base)
    bmesh.ops.transform(P.bm, matrix=lean, verts=P.bm.verts[n0:])
    return lean @ V(base.x, base.y, top)


def stack(hp, st):
    standing = [(n, s) for n, s in (("L", -1), ("R", 1)) if n not in st.get("pipe_gone", ())]
    centre_x = sum(s * 0.23 for _, s in standing) / len(standing)
    P = Part("stack", hp, (centre_x, -0.40, 0.40))
    P.anchors = {}
    for name, s in standing:
        top = 0.46 if name in st.get("pipe_short", ()) else 0.48
        P.anchors[f"anchor_exhaust_{name}"] = pipe(P, s, top, st.get("pipe_tilt", {}).get(name, 0.0), 12 if hp else 6)
    return P


def hook(hp, tag):
    sx, sy = TAGS[tag]
    y = sy * DUCT_Y
    P = Part(f"hook_{tag}", hp, (sx * HOOK_X, y, Z_BOT))
    arm = sorted((sx * (HOOK_X - 0.02), sx * (HOOK_X + 0.02)))
    P.hexa(box_pts(arm[0], arm[1], y - 0.08, y + 0.08, 0.045, Z_BOT + 0.01), IRON, ch=0.0, bolts=0.05)
    toe = sorted((sx * (HOOK_X - 0.13), sx * (HOOK_X + 0.02)))
    P.hexa(box_pts(toe[0], toe[1], y - 0.08, y + 0.08, 0.045, 0.085), IRON, ch=0.0, flat_bottom=False)
    return P


def cradle(hp, side):
    P = Part("cradle_L" if side < 0 else "cradle_R", hp, (side * HOOK_X, 0.0, Z_BOT))
    x = sorted((side * (HOOK_X - 0.025), side * (HOOK_X + 0.025)))
    P.hexa(box_pts(x[0], x[1], -DUCT_Y - 0.08, DUCT_Y + 0.08, 0.115, Z_BOT), IRON, ch=0.0, bolts=0.05)
    return P


def leg(hp, tag):
    sx, sy = TAGS[tag]
    hx, hy = sx * LEG_X, sy * LEG_Y
    P = Part(f"leg_{tag}", hp, (hx, hy, Z_BOT))
    off = sx * 0.03
    pts = rect_pts((hx + off - 0.04, hx + off + 0.04, hy - 0.04, hy + 0.04), 0.03, (hx - 0.05, hx + 0.05, hy - 0.05, hy + 0.05), Z_BOT)
    P.hexa(pts, IRON, roles={"T": IRON}, ch=0.0, bolts=0.05)
    P.hexa(box_pts(hx + off - 0.09, hx + off + 0.09, hy - 0.10, hy + 0.10, 0.0, 0.032), IRON, ch=0.012 if hp else 0.0, bolts=0.06)
    return P


def debris(hp):
    P = Part("debris", hp, (0.0, 0.0, 0.0))
    P.hexa([V(0.46, -0.09, 0.0), V(0.78, -0.12, 0.0), V(0.80, 0.10, 0.0), V(0.44, 0.08, 0.0),
            V(0.46, -0.09, 0.035), V(0.78, -0.12, 0.05), V(0.80, 0.10, 0.03), V(0.44, 0.08, 0.035)], SLAG, ch=0.01)
    P.hexa([V(-0.88, -0.58, 0.0), V(-0.34, -0.60, 0.0), V(-0.36, -0.22, 0.0), V(-0.86, -0.24, 0.0),
            V(-0.84, -0.54, 0.07), V(-0.40, -0.55, 0.05), V(-0.42, -0.28, 0.06), V(-0.82, -0.30, 0.08)], SCORCH, ch=0.01)
    return P




FIXED_HINGES = {
    "stern_plate": ((1, 0, 0), -1, V(0.0, -0.70, 0.26)),
    "elytron_aft": ((1, 0, 0), -1, V(0.0, -0.06, 0.355)),
    "elytron_mid": ((0, 0, 1), 1, V(0.0, 0.0, 0.355)),
    "bridge": ((0, 1, 0), 1, V(0.0, 0.30, 0.355)),
    "prow": ((1, 0, 0), -1, V(0.0, 0.46, 0.28)),
}


def corner_hinge(kind, tag):
    sx, sy = TAGS[tag]
    return {
        "hook": ((0, 1, 0), sx, V(sx * HOOK_X, sy * DUCT_Y, Z_BOT)),
        "leg": ((0, 1, 0), sx, V(sx * LEG_X, sy * LEG_Y, Z_BOT)),
        "vent": ((1, 0, 0), -sy, V(sx * DUCT_X, sy * (DUCT_Y + half_at(0.21)), 0.21)),
        "clad": ((0, 1, 0), sx, V(sx * (DUCT_X + half_at(0.19)), sy * DUCT_Y, 0.19)),
    }[kind]


RIDERS = {"deck_plate": "elytron_aft"}


def hinge_for(name):
    if name in FIXED_HINGES:
        return FIXED_HINGES[name]
    kind, tag = name.split("_")
    return corner_hinge(kind, tag)


def move(part, matrix):
    """Transform a part together with its pivot and the anchors it carries."""
    part.transform(matrix)
    part.pivot = matrix @ part.pivot
    part.anchors = {name: matrix @ point for name, point in getattr(part, "anchors", {}).items()}


def rot_about(axis, deg, origin):
    o = Vector(origin)
    return Matrix.Translation(o) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-o)


def tagged(p):
    suffix = p.name.split("_")[-1]
    return suffix if suffix in TAGS else None


def corner_parts(hp, tag, st):
    return [duct(hp, tag, st), cladding(hp, tag), vent(hp, tag), rotor(hp, tag, st), hook(hp, tag), leg(hp, tag)]


def spine_parts(hp, st):
    parts = [hull(hp), prow(hp), stern(hp, st), stern_plate(hp), bridge(hp), elytron_mid(hp, st), stack(hp, st),
             cradle(hp, -1), cradle(hp, 1), elytron_aft(hp), deck_plate(hp)]
    if "elytron_aft" in st.get("gone", ()):
        parts.append(frame_ribs(hp, st.get("ribs_broken", False)))
    return parts


def side_matrix(st, side):
    """Yaw then roll of everything on one side of the spine."""
    m = Matrix.Identity(4)
    if side in st.get("side_yaw", {}):
        m = rot_about((0, 0, 1), st["side_yaw"][side], (side * DUCT_X, 0, 0.3)) @ m
    if side in st.get("side_roll", {}):
        m = rot_about((0, 1, 0), -st["side_roll"][side] * side, (side * 0.90, 0, 0.15)) @ m
    return m


def is_leg(p):
    return p.name.startswith("leg_")


def crush_legs(parts):
    """A leg pushed below the ground is compressed about its hip, so the hip stays on the housing underside."""
    for p in parts:
        low = min(v.co.z for v in p.bm.verts) if is_leg(p) else 0.0
        if low < -1e-9:
            hip = p.pivot.z
            scale = Matrix.Translation((0, 0, hip)) @ Matrix.Scale(hip / (hip - low), 4, (0, 0, 1)) @ Matrix.Translation((0, 0, -hip))
            move(p, scale)


def damage(parts, st):
    for p in parts:
        host = RIDERS.get(p.name, p.name)
        deg = st.get("hinge", {}).get(host)
        if deg:
            axis, sign, origin = hinge_for(host)
            move(p, rot_about(axis, deg * sign, origin))
    for side in (-1, 1):
        m = side_matrix(st, side)
        for p in parts:
            if p.side == side:
                move(p, m)


def assign_sides(parts):
    for p in parts:
        tag = tagged(p)
        p.side = TAGS[tag][0] if tag else {"cradle_L": -1, "cradle_R": 1}.get(p.name, 0)


def sink(parts, hp, depth):
    for p in parts:
        move(p, Matrix.Translation((0, 0, -depth)))
    parts.append(debris(hp))


def assemble(hp, wear):
    st = STATE[wear]
    parts = spine_parts(hp, st)
    for tag in TAGS:
        parts += corner_parts(hp, tag, st)
    gone = st.get("gone", ())
    for p in [p for p in parts if p.name in gone]:
        p.bm.free()
    parts = [p for p in parts if p.name not in gone]
    assign_sides(parts)
    damage(parts, st)
    if st.get("sink"):
        sink(parts, hp, st["sink"])
    crush_legs(parts)
    return parts


def build(hp, wear):
    parts = assemble(hp, wear)
    anchors = {name: point for p in parts for name, point in getattr(p, "anchors", {}).items()}
    for i, p in enumerate(parts):
        p.finish(i)
    return parts, anchors
