"""Meridian Scout Buggy geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns Part objects (bmesh, world space, +Y forward, tiles) and effect anchors.
Wear 100/60/25/0 (0 = wreck) changes the SHAPE through the cumulative DAMAGE table (no value shrinks from one state to
the next) and by dropping parts. Face layers: region, team, part (see harvester_geo). Every finished part is rebuilt in
canonical element order by Part.finish (harvester_canon). A part's pivot and orientation follow every transform, so the
pivot stays on the joint and the part's local +Y stays on its own axis.
"""

import math

import bmesh
from mathutils import Matrix, Quaternion, Vector

from harvester_geo import FACES, GLASS, IRON, LIME, OXIDE, RUBBER, SCORCH, SLAG, STEEL, TEAM, Part, V, box_pts, lerp, rect_pts

WR, WH, WX = 0.19, 0.06, 0.275
WY = 0.30
WHEELS = {"FL": (-1, WY), "FR": (1, WY), "BL": (-1, -WY), "BR": (1, -WY)}
GUN_Z = 0.435
BOLT_R = 0.011
SEAM_DEPTH = 0.0045
SEAM_WIDTH = 0.0042
GUN_Y = -0.26
MUZZLE_Y = 0.27
CAGE_Z = 0.54
NO_SHIFT = (0.0, 0.0, 0.0)

# part name: (rotation origin, {wear: (degrees about X, Y, Z in that order, then world shift)})
DAMAGE = {
    "bonnet": ((0.0, 0.12, 0.34), {60: (4, 0, 0, NO_SHIFT), 25: (50, 0, 0, NO_SHIFT), 0: (55, 9, 0, NO_SHIFT)}),
    "bullbar": ((0.25, 0.50, 0.2), {60: (4, 0, -2.5, (0.0, -0.014, 0.0)), 25: (8, 0, -4, (0.025, -0.02, -0.02)), 0: (8, 0, -9, (0.025, -0.07, -0.03))}),
    "cage_L": ((-0.20, -0.05, 0.30), {60: (0, -6, 0, NO_SHIFT), 25: (0, -32, 0, (0.0, 0.0, -0.02)), 0: (10, -32, 0, (0.0, 0.0, -0.04))}),
    "cage_R": ((0.20, -0.05, 0.30), {0: (-7, 9, 0, NO_SHIFT)}),
    "front_hoop": ((0.2, 0.0, CAGE_Z), {25: (0, -5, 0, NO_SHIFT), 0: (0, -12, 0, (0.0, 0.02, -0.12))}),
    "cage_cap": ((0.195, -0.12, CAGE_Z), {60: (0, -3, 0, NO_SHIFT), 25: (0, -14, 0, NO_SHIFT), 0: (6, -22, 0, (0.0, 0.04, -0.015))}),
    "rear_plate": ((0.0, -0.52, 0.12), {60: (0, 0, 1.5, (0.0, 0.006, 0.0)), 25: (-9, 0, 3, (0.015, 0.01, 0.0)), 0: (-14, 0, 6, (0.015, 0.01, 0.0))}),
    "door_L": ((-0.30, 0.095, 0.31), {60: (0, 9, 0, NO_SHIFT), 25: (0, 14, 0, (-0.005, 0.0, -0.03))}),
    "exhaust": ((-0.15, -0.45, 0.28), {25: (0, -10, 0, NO_SHIFT), 0: (0, -18, 0, NO_SHIFT)}),
    "gun_mount": ((0.0, -0.165, 0.395), {60: (-7, 0, 0, NO_SHIFT), 25: (-16, 0, 9, NO_SHIFT), 0: (-22, 0, 12, NO_SHIFT)}),
    "gun": ((0.0, -0.18, GUN_Z), {25: (-10, 0, 0, NO_SHIFT), 0: (-10, 0, 14, (0.24, -0.04, -(GUN_Z - 0.12)))}),
}
FLAT_WHEELS = {"FR": {25: 0.78, 0: 0.70}, "BL": {0: 0.70}}
GROUP_TILT = {25: (3.0, -2.5), 0: (4.0, -3.0)}
GONE_WHEELS = {100: set(), 60: set(), 25: {"FL"}, 0: {"FL", "BR"}}
GONE_FENDERS = {100: set(), 60: {"FL"}, 25: {"FL", "BR"}, 0: {"FL", "FR", "BR"}}
BODY_GROUP = ("body", "stowage", "bonnet", "bullbar", "cage", "front_hoop", "rear_plate", "door", "gun_mount", "gun", "fender", "exhaust", "headlamps")


class BPart(Part):
    """Low poly keeps chamfers only on the big forms; the bake carries the rest."""

    def hexa(self, pts, *a, ch=0.0, **kw):
        return super().hexa(pts, *a, ch=ch if self.hp or ch >= 0.019 else 0.0, **kw)

    def __init__(self, name, hp, pivot=(0.0, 0.0, 0.0)):
        super().__init__(name, hp, pivot)
        self.markers = {}
        self.orientation = Quaternion()

    def transform(self, matrix):
        super().transform(matrix)
        self.markers = {key: matrix @ point for key, point in self.markers.items()}
        self.pivot = matrix @ self.pivot
        self.orientation = matrix.to_quaternion() @ self.orientation

    def drop_plane(self, point, normal):
        """Delete every face lying in the plane through `point` whose normal points along `normal` (a hidden contact face)."""
        normal, origin = Vector(normal).normalized(), Vector(point)
        doomed = [f for f in self.bm.faces if f.normal.dot(normal) > 0.99 and all(abs((v.co - origin).dot(normal)) < 1e-4 for v in f.verts)]
        bmesh.ops.delete(self.bm, geom=doomed, context="FACES_ONLY")

    def drop_face(self, pts, key):
        """Delete every face lying in the plane of the box face `key` (a hidden contact face, in low and high poly alike)."""
        corners = [Vector(pts[i]) for i in FACES[key]]
        normal = (corners[1] - corners[0]).cross(corners[2] - corners[0]).normalized()
        if normal.dot(corners[0] - sum(pts, Vector()) / len(pts)) < 0:
            normal.negate()
        self.drop_plane(corners[0], normal)

    def face(self, verts, region, team=False):
        return super().face(verts, TEAM if team else region, team)

    def bolt_ring(self, f, spacing, inset=0.02, r=BOLT_R):
        super().bolt_ring(f, spacing, inset, r)

    def panelize(self, f, cell):
        if len(f.verts) != 4:
            return
        a, b = (f.verts[0].co - f.verts[1].co).length, (f.verts[0].co - f.verts[3].co).length
        nu, nv = max(1, round(a / cell)), max(1, round(b / cell))
        cells = self.split_grid(f, [i / nu for i in range(nu + 1)], [j / nv for j in range(nv + 1)])
        self.recess(list(cells.values()), SEAM_DEPTH, SEAM_WIDTH)
        for cf in cells.values():
            self.bolt_ring(cf, 0.08, inset=0.016)


def lathe_wheel(hp, tag, side, y, flat=1.0):
    P = BPart(f"wheel_{tag}", hp, (side * WX, y, WR))
    h, R = WH, WR
    if hp:
        prof = [(h + 0.02, 0.0), (h + 0.02, 0.045), (h + 0.008, 0.056), (h + 0.008, 0.09), (h - 0.012, 0.105), (h - 0.012, 0.125),
                (h, 0.135), (h, R - 0.045), (h - 0.008, R - 0.025), (h - 0.03, R - 0.006), (h - 0.045, R), (-h + 0.045, R),
                (-h + 0.03, R - 0.006), (-h + 0.008, R - 0.025), (-h, R - 0.045)]
        steps = 40
    else:
        prof = [(h, 0.0), (h, R - 0.03), (h - 0.028, R), (-h + 0.03, R), (-h, R - 0.03)]
        steps = 12
    prof = [(side * x, r) for x, r in prof]

    def region_of(a, b):
        mid = (a[1] + b[1]) / 2
        if mid > 0.15 or max(a[1], b[1]) > R - 0.08:
            return RUBBER, False
        return (STEEL if hp and mid < 0.09 else IRON), False

    P.lathe(prof, (side * WX, y, R), steps, region_of, rot=0.0)
    if hp:
        for k in range(6):
            ang = k * math.pi / 3
            p0 = V(side * (WX + h + 0.024), y + 0.075 * math.cos(ang), R + 0.075 * math.sin(ang))
            P.cyl(p0, p0 + V(side * 0.01, 0, 0), 0.009, 0.0075, 6, STEEL)
    if flat != 1.0:
        P.transform(Matrix.Diagonal((1, 1, flat, 1)))
    return P


def beam(P, a, b, width, region=IRON, ch=0.0, depth=None):
    """Square-section bar from a to b; the start cap is dropped because it sits inside another part."""
    a, b = Vector(a), Vector(b)
    axis = (b - a).normalized()
    side = axis.cross(V(0, 0, 1))
    if side.length < 1e-3:
        side = axis.cross(V(1, 0, 0))
    side.normalize()
    lift = side.cross(axis)
    hw, hd = width / 2, (width if depth is None else depth) / 2

    def ring(p):
        return [p - side * hw - lift * hd, p + side * hw - lift * hd, p + side * hw + lift * hd, p - side * hw + lift * hd]

    return P.hexa(ring(a) + ring(b), region, ch=ch, flat_bottom=False)


def toward(P, verts, region, direction):
    face = P.face(verts, region)
    if face.normal.dot(direction) < 0:
        face.normal_flip()
    return face


def arch_point(cy, cz, x, radius, angle):
    return V(x, cy + radius * math.cos(angle), cz + radius * math.sin(angle))


def arch_shell(P, cy, cz, side, steps, span=(0.0, 180.0)):
    """Fender arc over the upper half of a wheel: outer skin, outside lip and end caps."""
    r_in, r_out = WR + 0.015, WR + 0.037
    x0, x1 = (0.205, 0.345) if side > 0 else (-0.345, -0.205)
    out_x = x1 if side > 0 else x0
    angles = [math.radians(lerp(span[0], span[1], i / steps)) for i in range(steps + 1)]
    skin = [[arch_point(cy, cz, x, r_out, a) for a in angles] for x in (x0, x1)]
    lip = [arch_point(cy, cz, out_x, r_in, a) for a in angles]
    top = [[P.bm.verts.new(p) for p in row] for row in skin]
    lip_v = [P.bm.verts.new(p) for p in lip]
    for i in range(steps):
        mid = (angles[i] + angles[i + 1]) / 2
        radial = V(0, math.cos(mid), math.sin(mid))
        toward(P, [top[0][i], top[0][i + 1], top[1][i + 1], top[1][i]], SLAG, radial)
        outer = [top[side > 0][i], top[side > 0][i + 1], lip_v[i + 1], lip_v[i]]
        toward(P, outer, IRON, V(side, 0, 0))
    for end, a, sign in ((0, angles[0], -1), (steps, angles[-1], 1)):
        inner_end = P.bm.verts.new(arch_point(cy, cz, out_x, r_in, a))
        toward(P, [top[0][end], top[1][end], inner_end], IRON, V(0, -math.sin(a), math.cos(a)) * sign)


def fender(hp, tag, side, y):
    P = BPart(f"fender_{tag}", hp, (side * WX, y, WR))
    arch_shell(P, y, WR, side, 10 if hp else 6)
    if hp:
        for k in range(1, 9):
            a = math.radians(k * 20)
            for x in (side * 0.23, side * 0.32):
                p = arch_point(y, WR, x, WR + 0.037, a)
                P.bolt(p, V(0, math.cos(a), math.sin(a)), 0.011, 0.007)
    return P


def body(hp):
    P = BPart("body", hp)
    P.markers = {"smoke_engine": V(0.0, 0.25, 0.22), "smoke_cab": V(-0.18, 0.0, 0.32)}
    P.hexa(box_pts(-0.195, 0.195, -0.50, 0.44, 0.07, 0.19), IRON, ch=0.0, panel=0.3, bolts=0.06)
    cab = rect_pts((-0.205, 0.205, -0.19, 0.13), 0.12, (-0.19, 0.19, -0.19, 0.13), 0.29)
    P.hexa(cab, SLAG, roles={"T": OXIDE, "F": SLAG, "K": IRON}, ch=0.02, panel=0.2, bolts=0.06)
    tail = rect_pts((-0.205, 0.205, -0.495, -0.19), 0.12, (-0.19, 0.19, -0.495, -0.19), 0.29)
    P.hexa(tail, SLAG, roles={"T": IRON, "K": OXIDE}, ch=0.02, panel=0.22, bolts=0.06)
    for pts, key in ((cab, "F"), (cab, "K"), (tail, "F"), (tail, "K")):
        P.drop_face(pts, key)
    P.hexa(box_pts(-0.13, 0.13, 0.02, 0.13, 0.29, 0.345), IRON, roles={"F": SLAG}, ch=0.0, panel=0.0, flat_bottom=False)
    for s in (-1, 1):
        a, b = (0.045, 0.125) if s > 0 else (-0.125, -0.045)
        P.hexa(box_pts(a, b, -0.17, -0.03, 0.29, 0.345), RUBBER, ch=0.0, flat_bottom=False)
        P.hexa(rect_pts((a, b, -0.19, -0.16), 0.29, (a, b, -0.21, -0.17), 0.43), RUBBER, ch=0.0, flat_bottom=False)
    if hp:
        for yy in (-0.33, -0.39, -0.45):
            P.hexa(box_pts(-0.14, 0.14, yy, yy + 0.025, 0.278, 0.284), STEEL, ch=0.003)
    return P


def exhaust(hp):
    P = BPart("exhaust", hp, (-0.15, -0.45, 0.28))
    top = 0.47
    P.markers["anchor_exhaust"] = V(-0.15, -0.45, top + 0.01)
    P.cyl(V(-0.15, -0.45, 0.28), V(-0.15, -0.45, top), 0.032, segs=8 if hp else 6, region=IRON)
    P.cyl(V(-0.15, -0.45, top - 0.015), V(-0.15, -0.45, top + 0.005), 0.038, 0.036, segs=8 if hp else 6, region=IRON)
    if hp:
        for z in (0.34, 0.40):
            P.cyl(V(-0.15, -0.45, z), V(-0.15, -0.45, z + 0.012), 0.039, segs=12, region=STEEL)
    return P


def stowage(hp):
    P = BPart("stowage", hp, (0.0925, -0.445, 0.28))
    for x0 in (0.0, 0.115):
        P.hexa(box_pts(x0, x0 + 0.07, -0.465, -0.425, 0.28, 0.375), OXIDE, roles={"T": IRON}, ch=0.0, bolts=0.04, flat_bottom=False)
        if hp:
            P.cyl(V(x0 + 0.01, -0.445, 0.375), V(x0 + 0.06, -0.445, 0.375), 0.007, segs=6, region=IRON)
    return P


def bonnet(hp):
    P = BPart("bonnet", hp, (0.0, 0.12, 0.34))
    pts = [V(-0.205, 0.12, 0.19), V(0.205, 0.12, 0.19), V(0.205, 0.47, 0.19), V(-0.205, 0.47, 0.19),
           V(-0.185, 0.14, 0.335), V(0.185, 0.14, 0.335), V(0.185, 0.44, 0.26), V(-0.185, 0.44, 0.26)]
    faces = P.hexa(pts, SLAG, roles={"K": IRON, "F": SLAG}, ch=0.018, flat_bottom=True)
    top = faces["T"]
    corners = [v.co.copy() for v in top.verts]
    panel = P.plate(corners, 0.022, SLAG, V(0, 0, 1), inset=0.28, team=True, ch=0.014)
    if hp:
        P.slots(faces["F"], 4, 0.012, GLASS, u=(0.18, 0.82), v=(0.2, 0.8))
        for key in ("L", "R"):
            P.slots(faces[key], 3, 0.01, GLASS, u=(0.2, 0.8), v=(0.3, 0.8))
        cells = P.split_grid(panel["T"], [0, 0.1, 0.9, 1], [0, 0.1, 0.9, 1])
        P.recess([cells[(1, 1)]], 0.004, 0.005)
    return P


def headlamps(hp):
    P = BPart("headlamps", hp, (0.0, 0.45, 0.25))
    for s in (-1, 1):
        x = s * 0.145
        P.hexa(box_pts(x - 0.032, x + 0.032, 0.44, 0.478, 0.225, 0.275), IRON, roles={"F": STEEL if hp else IRON}, ch=0.0, flat_bottom=False)
        if hp:
            c = V(x, 0.478, 0.25)
            P.cyl(c, c + V(0, 0.006, 0), 0.02, segs=10, region=GLASS)
    return P


def bull_bar(hp):
    P = BPart("bullbar", hp, (0.0, 0.49, 0.2))
    P.hexa(box_pts(-0.25, 0.25, 0.48, 0.535, 0.115, 0.185), IRON, roles={"F": IRON, "T": IRON}, ch=0.012, bolts=0.06, flat_bottom=False)
    P.plate([V(-0.24, 0.535, 0.158), V(0.24, 0.535, 0.158), V(0.24, 0.535, 0.172), V(-0.24, 0.535, 0.172)], 0.004, LIME, V(0, 1, 0), ch=0.0)
    for x in (-0.22, 0.0, 0.22):
        beam(P, V(x, 0.51, 0.18), V(x, 0.52, 0.325), 0.034, IRON)
    beam(P, V(-0.25, 0.52, 0.32), V(0.25, 0.52, 0.32), 0.036, IRON)
    for s in (-1, 1):
        beam(P, V(s * 0.215, 0.49, 0.14), V(s * 0.215, 0.38, 0.14), 0.04, IRON)
    return P


def cage_side(hp, side):
    tag = "L" if side < 0 else "R"
    P = BPart(f"cage_{tag}", hp, (side * 0.20, -0.05, 0.30))
    x = side * 0.20
    beam(P, V(x, 0.06, 0.30), V(x, 0.0, CAGE_Z), 0.03, SLAG)
    beam(P, V(x, -0.20, 0.30), V(x, -0.17, CAGE_Z), 0.03, SLAG)
    beam(P, V(x, 0.0, CAGE_Z), V(x, -0.17, CAGE_Z), 0.03, SLAG, ch=0.0)
    beam(P, V(x, -0.17, CAGE_Z), V(x * 0.95, -0.42, 0.30), 0.026, IRON)
    beam(P, V(x, 0.03, 0.42), V(x, -0.185, 0.42), 0.022, IRON)
    return P


def front_hoop(hp):
    P = BPart("front_hoop", hp, (0.0, 0.0, CAGE_Z))
    beam(P, V(-0.20, 0.0, CAGE_Z), V(0.20, 0.0, CAGE_Z), 0.03, SLAG)
    beam(P, V(-0.20, 0.03, 0.345), V(0.20, 0.03, 0.345), 0.03, IRON)
    return P


def cage_cap(hp):
    P = BPart("cage_cap", hp, (0.0, -0.145, CAGE_Z))
    base = P.hexa(rect_pts((-0.215, 0.215, -0.27, -0.02), 0.525, (-0.20, 0.20, -0.26, -0.03), 0.555), SLAG, ch=0.018, flat_bottom=False)
    top = [v.co.copy() for v in base["T"].verts]
    panel = P.plate(top, 0.014, SLAG, V(0, 0, 1), inset=0.18, team=True, ch=0.01)
    if hp:
        cells = P.split_grid(panel["T"], [0, 0.08, 0.92, 1], [0, 0.18, 0.82, 1])
        P.recess([cells[(1, 1)]], 0.003, 0.004)
    return P


def rear_plate(hp):
    P = BPart("rear_plate", hp, (0.0, -0.52, 0.12))
    face = P.hexa(rect_pts((-0.205, 0.205, -0.525, -0.495), 0.115, (-0.19, 0.19, -0.518, -0.495), 0.30), SLAG,
                  roles={"F": IRON, "T": IRON}, ch=0.018, bolts=0.06, panel=0.0, flat_bottom=False)
    if hp:
        for k in range(5):
            x = -0.15 + k * 0.075
            P.plate([V(x, -0.525, 0.15), V(x + 0.022, -0.525, 0.15), V(x + 0.054, -0.525, 0.25), V(x + 0.032, -0.525, 0.25)], 0.003, LIME, V(0, -1, 0), ch=0.0)
        cells = P.split_grid(face["K"], [0, 0.08, 0.92, 1], [0, 0.1, 0.9, 1])
        P.recess([cells[(1, 1)]], 0.004, 0.005)
    for sx in (-1, 1):
        P.hexa(box_pts(sx * 0.15 - 0.025, sx * 0.15 + 0.025, -0.535, -0.52, 0.265, 0.29), OXIDE, ch=0.0, flat_bottom=False)
    return P


def door(hp, side):
    tag = "L" if side < 0 else "R"
    P = BPart(f"door_{tag}", hp, (side * 0.30, 0.10, 0.30))
    xb, xt = side * 0.325, side * 0.21

    def pt(u, v):
        return V(lerp(xb, xt, v), lerp(-0.098, 0.098, u), lerp(0.115, 0.32, v))

    quad = [pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1)]
    P.plate(quad, 0.026, SLAG, V(side, 0, 0.6), team=True, ch=0.014, roles={"B": IRON}, bolts=0.07)
    if hp:
        for f in list(P.bm.faces):
            if f.is_valid and f.calc_area() > 0.02 and f[P.team] > 0.5 and f.normal.x * side > 0.3:
                cells = P.split_grid(f, [0, 0.14, 0.86, 1], [0, 0.14, 0.86, 1])
                P.recess([cells[(1, 1)]], 0.004, 0.004)
    return P


def gun_mount(hp):
    P = BPart("gun_mount", hp, (0.0, -0.165, 0.395))
    P.cyl(V(0, -0.30, 0.345), V(0, -0.30, 0.385), 0.07, 0.065, 10 if hp else 8, IRON)
    for s in (-1, 1):
        a, b = (0.05, 0.072) if s > 0 else (-0.072, -0.05)
        P.hexa(box_pts(a, b, -0.34, -0.26, 0.385, 0.46), IRON, roles={"L": SLAG, "R": SLAG}, ch=0.0, bolts=0.04, flat_bottom=False)
    shield = P.hexa(rect_pts((-0.105, 0.105, -0.185, -0.152), 0.395, (-0.095, 0.095, -0.175, -0.152), 0.525), SLAG,
                    roles={"F": SLAG, "K": SLAG, "T": IRON}, ch=0.012, bolts=0.05, flat_bottom=False)
    if hp:
        cells = P.split_grid(shield["F"], [0, 0.4, 0.6, 1], [0, 0.35, 0.55, 1])
        P.recess([cells[(1, 1)]], 0.01, 0.002, GLASS)
    return P


def gun(hp):
    P = BPart("gun", hp, (0.0, GUN_Y, GUN_Z))
    P.hexa(box_pts(-0.035, 0.035, -0.37, -0.18, 0.405, 0.47), IRON, roles={"T": IRON}, ch=0.0, bolts=0.04, flat_bottom=False)
    P.hexa(box_pts(-0.135, -0.075, -0.31, -0.21, 0.405, 0.45), SLAG, roles={"T": IRON}, ch=0.0, bolts=0.04, flat_bottom=False)
    P.cyl(V(-0.075, -0.26, 0.425), V(-0.035, -0.26, 0.425), 0.008, segs=4, region=IRON, caps=False)
    seg = 16 if hp else 8
    P.cyl(V(0, -0.18, GUN_Z), V(0, -0.02, GUN_Z), 0.034, segs=seg, region=IRON, caps=False)
    P.cyl(V(0, -0.02, GUN_Z), V(0, MUZZLE_Y - 0.05, GUN_Z), 0.026, segs=seg, region=STEEL if hp else IRON)
    P.markers["anchor_muzzle"] = V(0.0, MUZZLE_Y, GUN_Z)
    P.cyl(V(0, MUZZLE_Y - 0.05, GUN_Z), V(0, MUZZLE_Y, GUN_Z), 0.034, 0.032, seg, IRON)
    if hp:
        for yy in (-0.14, -0.1, -0.06):
            P.cyl(V(0, yy, GUN_Z), V(0, yy + 0.012, GUN_Z), 0.039, segs=seg, region=STEEL)
    return P


def debris(hp):
    P = BPart("debris", hp, (-0.265, 0.335, 0.0))
    P.hexa([V(-0.36, 0.22, 0.0), V(-0.17, 0.25, 0.0), V(-0.17, 0.46, 0.0), V(-0.36, 0.43, 0.0),
            V(-0.36, 0.22, 0.03), V(-0.17, 0.25, 0.03), V(-0.17, 0.46, 0.05), V(-0.36, 0.43, 0.03)], SCORCH, ch=0.01)
    return P


def apply_damage(part, wear):
    entry = DAMAGE.get(part.name)
    if entry is None or wear not in entry[1]:
        return
    origin, states = entry
    rx, ry, rz, shift = states[wear]
    for axis, degrees in (("X", rx), ("Y", ry), ("Z", rz)):
        if degrees:
            part.rotate(axis, degrees, origin)
    if shift != NO_SHIFT:
        part.shift(V(*shift))


def in_group(name, names):
    return any(name == n or name.startswith(n + "_") for n in names)


def rot_about(axis, deg, origin):
    return Matrix.Translation(Vector(origin)) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-Vector(origin))


def tilt_body_group(parts, wear):
    """The tub settles: every part riding on the body takes the same tilt; the torn-off gun does not."""
    if wear not in GROUP_TILT:
        return
    pitch, roll = GROUP_TILT[wear]
    matrix = Matrix.Translation(V(0.012, 0, 0)) @ rot_about("Y", roll, (0, 0, 0)) @ rot_about("X", pitch, (0, 0, 0))
    riding = tuple(n for n in BODY_GROUP if not (wear == 0 and n == "gun"))
    for part in parts:
        if in_group(part.name, riding):
            part.transform(matrix)


def wheels_and_fenders(hp, wear):
    parts = []
    for tag, (side, y) in WHEELS.items():
        if tag not in GONE_WHEELS[wear]:
            parts.append(lathe_wheel(hp, tag, side, y, FLAT_WHEELS.get(tag, {}).get(wear, 1.0)))
        if tag not in GONE_FENDERS[wear]:
            parts.append(fender(hp, tag, side, y))
    return parts


def build(hp, wear):
    parts = [body(hp), exhaust(hp), stowage(hp), cage_side(hp, -1), cage_side(hp, 1), cage_cap(hp), front_hoop(hp)]
    parts += [bonnet(hp), headlamps(hp), bull_bar(hp), rear_plate(hp)]
    parts += [door(hp, s) for s in (-1, 1) if wear > 25 or (wear == 25 and s < 0)]
    parts += [gun_mount(hp), gun(hp)]
    parts += wheels_and_fenders(hp, wear)
    if wear == 0:
        parts.append(debris(hp))
    for part in parts:
        apply_damage(part, wear)
    tilt_body_group(parts, wear)
    for i, p in enumerate(parts):
        p.finish(i)
    anchors = {}
    for p in parts:
        anchors.update(p.markers)
    if wear > 25:
        del anchors["smoke_engine"], anchors["smoke_cab"]
    return parts, anchors
