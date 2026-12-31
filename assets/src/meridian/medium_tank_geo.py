"""Meridian medium tank geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns named Parts (bmesh in world space, +Y forward, z up, tiles) and effect anchors.
`hp=True` adds bevels, panel gaps, bolts, road wheels, grille slots and thin limewash decals on top of the
SAME large forms. Face layers: region (palette id), team (TEAM mask), part (index).
Hull is 1.3 long (y -0.65..0.65), the gun adds 0.5 (muzzle at y 1.15). Wear 100/60/25/0 (0 = wreck).
"""

import math
import os
import sys

import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harvester_geo import (  # noqa: E402
    CHALK, FACES, GAUGE, GLASS, IRON, LIME, ORE, OXIDE, RUBBER, SCORCH, SLAB, SLAG, STEEL, TEAM, V, Part, box_pts, hsh, lerp, rect_pts, tri_count,
)

C_TURRET = V(0.0, 0.04, 0.44)
C_GUN = V(0.0, 0.28, 0.54)
WHEEL_YS = (-0.44, -0.15, 0.14, 0.43)
SKIRT_SEGS = ((-0.56, -0.31), (-0.29, -0.02), (0.0, 0.27), (0.29, 0.56))
TRACK_OUT = [(-0.55, 0.0), (0.50, 0.0), (0.62, 0.10), (0.645, 0.19), (0.57, 0.31), (-0.50, 0.31), (-0.62, 0.23), (-0.645, 0.09)]

HULL = rect_pts((-0.40, 0.40, -0.62, 0.64), 0.12, (-0.33, 0.33, -0.42, 0.34), 0.44)
ROOF_Z = 0.60
SWING = {(60, 1, 3): 7, (25, 1, 3): 15, (25, 1, 2): 9, (0, 1, 3): 24}


def hull_pt(face, u, v):
    idx = {"F": (3, 2, 6, 7), "K": (1, 0, 4, 5)}[face]
    a, b, c, d = (HULL[i] for i in idx)
    return a.lerp(b, u).lerp(d.lerp(c, u), v)


def bevel_faces(P, faces, width, segments=3):
    """Bevel every edge of `faces`; re-copy face attributes onto the new strips from their original neighbour."""
    keep = set(faces)
    bm_edges = {e for f in faces for e in f.edges}
    P.bm.edges.index_update()
    edges = sorted(bm_edges, key=lambda e: e.index)
    res = bmesh.ops.bevel(P.bm, geom=edges, offset=width, offset_type="OFFSET", segments=segments, profile=0.6, affect="EDGES")
    for f in res["faces"]:
        nb = next((n for e in f.edges for n in e.link_faces if n in keep and n.is_valid), None)
        if nb is not None:
            f[P.reg], f[P.team] = nb[P.reg], nb[P.team]


def poly_solid(P, pts, x0, x1, region, cap_region=None, ch=0.0):
    """Extrude a (y, z) outline between x0 and x1."""
    bm = P.bm
    ra = [bm.verts.new((x0, y, z)) for y, z in pts]
    rb = [bm.verts.new((x1, y, z)) for y, z in pts]
    n = len(pts)
    fs = [P.face([ra[i], ra[(i + 1) % n], rb[(i + 1) % n], rb[i]], region) for i in range(n)]
    cr = region if cap_region is None else cap_region
    fs.append(P.face(ra[::-1], cr))
    fs.append(P.face(rb, cr))
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    if P.hp:
        bevel_faces(P, fs, ch or 0.0045)
    return fs


def lathe_y(P, rings, cx, cz, steps, region_of, rot=0.0):
    """Revolve (y, r) rings about the line x = cx, z = cz parallel to Y; end rings are capped."""
    bm = P.bm
    loops = [
        [bm.verts.new((cx + r * math.cos(rot + k * 2 * math.pi / steps), y, cz + r * math.sin(rot + k * 2 * math.pi / steps))) for k in range(steps)]
        for y, r in rings
    ]
    fs = []
    for (a, ra), (b, rb), la, lb in zip(rings, rings[1:], loops, loops[1:]):
        reg, tm = region_of(a, b, ra, rb)
        for k in range(steps):
            k2 = (k + 1) % steps
            fs.append(P.face([la[k], la[k2], lb[k2], lb[k]], reg, tm))
    fs.append(P.face(loops[0][::-1], region_of(rings[0][0], rings[0][0], rings[0][1], rings[0][1])[0]))
    fs.append(P.face(loops[-1], region_of(rings[-1][0], rings[-1][0], rings[-1][1], rings[-1][1])[0]))
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    return fs


def road_wheel(P, side, y, hp_detail=True, segs=24):
    """Wheel on the track outer face (x 0.435..0.475 times side)."""
    cx, cz, r = side * 0.455, 0.115, 0.105
    x_in, x_out = side * 0.432, side * 0.478
    bm = P.bm
    prof = [(x_in, 0.0), (x_in, r * 0.96), (side * 0.445, r), (side * 0.463, r), (x_out, r * 0.92), (x_out, 0.62 * r), (side * 0.484, 0.58 * r), (side * 0.484, 0.0)]
    rings_v = []
    for x, rr in prof:
        if rr < 1e-6:
            rings_v.append([bm.verts.new((x, y, cz))])
        else:
            rings_v.append([bm.verts.new((x, y + rr * math.cos(k * 2 * math.pi / segs), cz + rr * math.sin(k * 2 * math.pi / segs))) for k in range(segs)])
    fs = []
    for a, b, pa, pb in zip(rings_v, rings_v[1:], prof, prof[1:]):
        mid = (pa[1] + pb[1]) / 2
        reg = RUBBER if mid > 0.85 * r else (STEEL if mid < 0.1 * r + 0.001 else IRON)
        if pa[1] == pb[1] and pa[1] > 0.5 * r:
            reg = IRON
        for k in range(segs):
            k2 = (k + 1) % segs
            vs = [a[k % len(a)], a[k2 % len(a)], b[k2 % len(b)], b[k % len(b)]]
            uniq = []
            for v in vs:
                if v not in uniq:
                    uniq.append(v)
            if len(uniq) >= 3:
                fs.append(P.face(uniq, reg))
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    for k in range(8):
        ang = k * math.pi / 4
        p0 = V(side * 0.484, y + 0.07 * math.cos(ang), cz + 0.07 * math.sin(ang))
        P.cyl(p0, p0 + V(side * 0.010, 0, 0), 0.009, 0.0075, 6, STEEL)


def low_wheel(P, side, y):
    """Low poly exposed road wheel: 8-sided drum on the track face."""
    P.cyl(V(side * 0.435, y, 0.115), V(side * 0.478, y, 0.115), 0.105, 0.098, 8, IRON, rot=math.pi / 8)


def slab_xy(P, pts, z0, z1, region, top_region, ch=0.0):
    """Extrude an (x, y) outline between z0 and z1; the bottom is dropped."""
    bm = P.bm
    lo = [bm.verts.new((x, y, z0)) for x, y in pts]
    hi = [bm.verts.new((x, y, z1)) for x, y in pts]
    n = len(pts)
    fs = [P.face([lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]], region) for i in range(n)]
    fs.append(P.face(hi, top_region))
    fs.append(P.face(lo[::-1], region))
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    bmesh.ops.delete(bm, geom=[fs.pop()], context="FACES_ONLY")
    if P.hp:
        bevel_faces(P, fs, ch or 0.0045)
    return fs


SHELF = [(-0.50, -0.50), (-0.40, -0.62), (0.40, -0.62), (0.50, -0.50), (0.50, 0.36), (0.40, 0.46), (-0.40, 0.46), (-0.50, 0.36)]
SHELF_BITES = {
    100: {},
    60: {0: [(-0.50, -0.34), (-0.30, -0.62)]},
    25: {0: [(-0.50, -0.20), (-0.20, -0.62)], 4: [(0.50, 0.18), (0.30, 0.46)]},
    0: {0: [(-0.50, -0.10), (-0.12, -0.62)], 3: [(0.50, -0.20), (0.22, -0.62)], 4: [(0.50, 0.05), (0.26, 0.46)]},
}


def shelf_points(wear):
    """Shelf outline with corner chunks missing; each bite replaces the two outline points starting at its index."""
    bites = SHELF_BITES[wear]
    out, i = [], 0
    while i < len(SHELF):
        if i in bites:
            out += bites[i]
            i += 2
        else:
            out.append(SHELF[i])
            i += 1
    return out


def hull_part(hp, wear):
    P = Part("hull", hp)
    P.hexa(box_pts(-0.38, 0.38, -0.60, 0.58, 0.06, 0.20), IRON, roles={"F": OXIDE}, ch=0.0, panel=0.3, bolts=0.06)
    faces = P.hexa(HULL, SLAG, roles={"T": IRON, "F": SLAG, "K": SLAG, "L": SLAG, "R": SLAG}, ch=0.03, flat_bottom=True, drop_bottom=True, panel=0.0, bolts=0.06)
    for s in (-1, 1):
        if (wear <= 25 and s < 0) or (wear == 0):
            continue
        P.cyl(V(s * 0.432, -0.50, 0.418), V(s * 0.432, -0.22, 0.418), 0.052, segs=10, region=OXIDE if s > 0 else IRON, rot=math.pi / 10)
        if hp:
            for y in (-0.46, -0.36, -0.26):
                P.cyl(V(s * 0.432, y - 0.007, 0.418), V(s * 0.432, y + 0.007, 0.418), 0.0545, segs=16, region=IRON)
    shelf = slab_xy(P, shelf_points(wear), 0.31, 0.365, IRON, IRON, 0.02)
    for s in (-1, 1):
        xs = (0.31, 0.50) if s > 0 else (-0.50, -0.31)
        if not ((wear <= 25 and s > 0) or (wear == 0 and s < 0)):
            P.hexa(rect_pts((xs[0], xs[1], 0.40, 0.64), 0.27, (xs[0], xs[1], 0.40, 0.50), 0.365), IRON, roles={"T": IRON}, ch=0.0, flat_bottom=False, panel=0.0, bolts=0.06)
        P.hexa(box_pts(s * 0.30 - 0.03, s * 0.30 + 0.03, -0.65, -0.58, 0.10, 0.19), OXIDE, ch=0.0)
        if (wear == 25 and s > 0) or wear == 0:
            continue
        tilt = 0.05 if (wear == 60 and s < 0) or (wear == 25 and s < 0) else 0.0
        P.cyl(V(s * 0.21, -0.43, 0.42), V(s * 0.21 + tilt, -0.58, 0.33), 0.036, segs=8, region=IRON, rot=math.pi / 8)
        P.cyl(V(s * 0.21 + tilt, -0.58, 0.33), V(s * 0.21 + tilt, -0.63, 0.31), 0.042, 0.04, 8, OXIDE, rot=math.pi / 8)
    if hp:
        rear = faces["K"]
        cells = P.split_grid(rear, [0, 0.10, 0.90, 1], [0, 0.20, 0.80, 1])
        mid = cells[(1, 1)]
        P.recess([mid], 0.01, 0.006, IRON)
        P.slots(mid, 6, 0.01, GLASS, u=(0.08, 0.92), v=(0.10, 0.90))
        for k, c in cells.items():
            if k != (1, 1):
                P.bolt_ring(c, 0.07, 0.008)
        decals(P, wear)
    return P



def chevron_quads(face, u0, u1, v_top, drop, w):
    """A V chevron on a hull face: two parallelogram strokes meeting at the middle."""
    um = (u0 + u1) / 2
    left = [hull_pt(face, u0, v_top), hull_pt(face, um, v_top - drop), hull_pt(face, um, v_top - drop - w), hull_pt(face, u0, v_top - w)]
    right = [hull_pt(face, um, v_top - drop), hull_pt(face, u1, v_top), hull_pt(face, u1, v_top - w), hull_pt(face, um, v_top - drop - w)]
    return left, right


def decals(P, wear):
    hints = {"F": V(0, 1, 0.5), "K": V(0, -1, 0.5)}
    for face, specs in (("F", ((0.14, 0.50, 0.88), (0.50, 0.86, 0.88), (0.14, 0.50, 0.62), (0.50, 0.86, 0.62))), ("K", ((0.18, 0.50, 0.88), (0.50, 0.82, 0.88)))):
        for u0, u1, vt in specs:
            for q in chevron_quads(face, u0, u1, vt, 0.16, 0.07):
                P.plate(q, 0.003, LIME, hints[face], ch=0.0)


def glacis_plate(hp, wear):
    P = Part("glacis_plate", hp, hull_pt("F", 0.5, 0.0))
    quad = [hull_pt("F", 0.06, 0.05), hull_pt("F", 0.94, 0.05), hull_pt("F", 0.94, 0.95), hull_pt("F", 0.06, 0.95)]
    P.plate(quad, 0.026, SLAG, V(0, 1, 0.4), ch=0.012, roles={"B": IRON}, panel=0.0, bolts=0.07)
    if hp:
        for q in chevron_quads("F", 0.14, 0.50, 0.88, 0.16, 0.07) + chevron_quads("F", 0.50, 0.86, 0.88, 0.16, 0.07) + chevron_quads("F", 0.14, 0.50, 0.62, 0.16, 0.07) + chevron_quads("F", 0.50, 0.86, 0.62, 0.16, 0.07):
            n = (hull_pt("F", 1, 0.5) - hull_pt("F", 0, 0.5)).cross(hull_pt("F", 0.5, 1) - hull_pt("F", 0.5, 0)).normalized()
            n = n if n.y > 0 else -n
            P.plate([p + n * 0.026 for p in q], 0.003, LIME, V(0, 1, 0.5), ch=0.0)
    n = (hull_pt("F", 1, 0.5) - hull_pt("F", 0, 0.5)).cross(hull_pt("F", 0.5, 1) - hull_pt("F", 0.5, 0)).normalized()
    n = n if n.y > 0 else -n
    t = (hull_pt("F", 0.5, 1) - hull_pt("F", 0.5, 0)).normalized()
    if wear == 60:
        P.rotate_axis(V(1, 0, 0), 5, hull_pt("F", 0.5, 0.0))
        P.shift(n * 0.006)
    if wear == 25:
        P.rotate_axis(V(1, 0, 0), 16, hull_pt("F", 0.5, 0.0))
        P.rotate_axis(n, 5, hull_pt("F", 0.5, 0.0))
        P.shift(n * 0.012)
    return P


def track_part(hp, side, wear):
    tag = "L" if side < 0 else "R"
    P = Part(f"track_{tag}", hp, (side * 0.38, 0.0, 0.15))
    x0, x1 = (0.30, 0.466) if side > 0 else (-0.466, -0.30)
    poly_solid(P, TRACK_OUT, x0, x1, IRON, RUBBER if hp else None, ch=0.0)
    gone = missing_skirts(wear, side)
    if hp:
        for y in WHEEL_YS:
            road_wheel(P, side, y)
        for y, r in ((-0.53, 0.115), (0.51, 0.105)):
            c0, c1 = V(side * 0.462, y, 0.165), V(side * 0.478, y, 0.165)
            P.cyl(c0, c1, r, r * 0.95, 16, STEEL)
    else:
        for k, y in enumerate(WHEEL_YS):
            if k in gone:
                low_wheel(P, side, y)
    if wear == 0 and side < 0:
        P.rotate("X", -5, V(side * 0.38, 0.6, 0.0))
        P.shift(V(-0.01, 0, 0))
    return P


def missing_skirts(wear, side):
    if wear == 60:
        return {1, 2} if side < 0 else {0}
    if wear == 25:
        return {0, 1, 2, 3} if side < 0 else {0, 1}
    if wear == 0:
        return {0, 1, 2, 3} if side < 0 else {0, 1, 2}
    return set()


def skirt_part(hp, side, wear):
    tag = "L" if side < 0 else "R"
    P = Part(f"skirt_{tag}", hp, (side * 0.485, 0.0, 0.31))
    gone = missing_skirts(wear, side)
    for k, (y0, y1) in enumerate(SKIRT_SEGS):
        if k in gone:
            continue
        xa, xb = (0.47, 0.50) if side > 0 else (-0.50, -0.47)
        xc, xd = (0.46, 0.485) if side > 0 else (-0.485, -0.46)
        pts = rect_pts((xa, xb, y0, y1), 0.13, (xc, xd, y0, y1), 0.31)
        roles = {"B": IRON, "T": IRON, "K": SLAG, "F": SLAG, "L": SLAG, "R": SLAG}
        if hp:
            roles = {"B": IRON, "T": IRON, "K": IRON, "F": IRON, "L": SLAG, "R": SLAG}
        before = {id(f) for f in P.bm.faces}
        P.hexa(pts, SLAG, roles=roles, ch=0.012 if not hp else 0.012, panel=0.0, bolts=0.08, flat_bottom=False)
        new = [f for f in P.bm.faces if id(f) not in before]
        swing = SWING.get((wear, 1 if side > 0 else 0, k))
        if swing:
            ring = [f for f in new if f.is_valid]
            verts = list(dict.fromkeys(v for f in ring for v in f.verts))
            bmesh.ops.transform(P.bm, matrix=Matrix.Translation(V(0, y1, 0.31)) @ Matrix.Rotation(math.radians(swing), 4, "X") @ Matrix.Translation(V(0, -y1, -0.31)), verts=verts)
    return P


def team_box(P, x0, x1, y0, y1, z0, z1, region_t=SLAG):
    P.hexa(box_pts(x0, x1, y0, y1, z0, z1), IRON, roles={"T": (region_t, True), "K": (region_t, True), "L": (region_t, True), "R": (region_t, True), "F": IRON}, ch=0.02, flat_bottom=True, panel=0.0, bolts=0.05)


def turret_part(hp, wear):
    P = Part("turret", hp, C_TURRET)
    body = rect_pts((-0.30, 0.30, -0.34, 0.28), 0.45, (-0.225, 0.225, -0.30, 0.08), ROOF_Z)
    P.hexa(body, SLAG, roles={"T": IRON, "B": IRON}, ch=0.04, flat_bottom=True, panel=0.0, bolts=0.07)
    roof = [V(-0.22, -0.31, ROOF_Z), V(0.22, -0.31, ROOF_Z), V(0.22, 0.10, ROOF_Z), V(-0.22, 0.10, ROOF_Z),
            V(-0.205, -0.295, ROOF_Z + 0.024), V(0.205, -0.295, ROOF_Z + 0.024), V(0.205, 0.09, ROOF_Z + 0.078), V(-0.205, 0.09, ROOF_Z + 0.078)]
    P.hexa(roof, SLAG, roles={"T": (SLAG, True), "L": (SLAG, True), "R": (SLAG, True), "K": (SLAG, True), "F": (SLAG, True)}, ch=0.014, flat_bottom=False, panel=0.0, bolts=0.0)
    P.hexa(box_pts(-0.16, 0.16, 0.19, 0.32, 0.47, 0.61), IRON, roles={"F": STEEL}, ch=0.02, flat_bottom=False, bolts=0.05)
    for s in (-1, 1):
        for y in (0.09, 0.145, 0.20):
            P.cyl(V(s * 0.262, y, 0.505), V(s * 0.292, y, 0.55), 0.021, 0.018, 6, IRON, rot=math.pi / 6)
    if hp:
        top = [f for f in P.bm.faces if f.normal.z > 0.9 and f[P.team] > 0.5 and f.calc_area() > 0.05]
        for f in top:
            cells = P.split_grid(f, [0, 0.1, 0.9, 1], [0, 0.1, 0.9, 1])
            P.recess([cells[(1, 1)]], 0.004, 0.004)
        for s in (-1, 1):
            for y in (-0.22, 0.0):
                P.cyl(V(s * 0.26, y, 0.53), V(s * 0.272, y, 0.53), 0.008, 0.007, 6, STEEL)
        pennant(P)
    return P



def pennant(P):
    """Charter pennant decal on the turret rear: chevron over 3 bolts, thin plates only in the bake source."""
    pt = lambda x, z: V(x, -0.3405 + 0.04 * (z - 0.45) / 0.15, z)
    stroke = [[pt(-0.06, 0.575), pt(0.0, 0.525), pt(0.0, 0.495), pt(-0.06, 0.545)],
              [pt(0.0, 0.525), pt(0.06, 0.575), pt(0.06, 0.545), pt(0.0, 0.495)]]
    for q in stroke:
        P.plate(q, 0.003, LIME, V(0, -1, 0), ch=0.0)
    for x in (-0.045, 0.0, 0.045):
        P.bolt(pt(x, 0.47), V(0, -1, 0.27), 0.008, 0.007, CHALK)



def stowage_part(hp, side, wear):
    tag = "L" if side < 0 else "R"
    P = Part(f"stowage_{tag}", hp, (side * 0.29, -0.31, 0.45))
    if wear == 25 and side < 0 or wear == 0:
        return P
    xa, xb = (0.22, 0.355) if side > 0 else (-0.355, -0.22)
    xc, xd = (0.22, 0.335) if side > 0 else (-0.335, -0.22)
    box = rect_pts((xa, xb, -0.40, -0.22), 0.45, (xc, xd, -0.39, -0.23), 0.55)
    P.hexa(box, IRON, roles={"T": (SLAG, True), "K": (SLAG, False), "L" if side > 0 else "R": (SLAG, False), "R" if side > 0 else "L": (SLAG, False), "F": IRON}, ch=0.02, flat_bottom=True, bolts=0.05)
    if hp:
        top = max((f for f in P.bm.faces if f.normal.z > 0.9), key=lambda f: f.calc_area(), default=None)
        if top is not None:
            cells = P.split_grid(top, [0, 0.12, 0.88, 1], [0, 0.12, 0.88, 1])
            P.recess([cells[(1, 1)]], 0.005, 0.004)
        for z in (0.48, 0.52):
            P.cyl(V(side * 0.29, -0.396, z), V(side * 0.29, -0.404, z), 0.014, 0.012, 8, STEEL)
    if wear == 60 and side < 0:
        P.rotate("Z", 7, V(side * 0.29, -0.20, 0.45))
        P.shift(V(0, 0, 0.012))
    return P



def roof_z(y):
    return ROOF_Z + 0.024 + 0.054 * (y + 0.295) / 0.385


def hatch_part(hp, name, centre, size, wear):
    cx, cy = centre
    z0 = roof_z(cy) + 0.03
    P = Part(name, hp, (cx, cy + size[1] / 2, z0))
    P.hexa(box_pts(cx - size[0] / 2, cx + size[0] / 2, cy - size[1] / 2, cy + size[1] / 2, z0, z0 + 0.022), SLAG, roles={"T": (SLAG, True)}, ch=0.01, flat_bottom=False, bolts=0.05)
    if name == "hatch_cmd":
        P.cyl(V(cx, cy, roof_z(cy) - 0.01), V(cx, cy, z0), size[0] * 0.56, segs=8, region=IRON, rot=math.pi / 8, caps=False)
    else:
        P.hexa(box_pts(cx - size[0] / 2 + 0.012, cx + size[0] / 2 - 0.012, cy - size[1] / 2 + 0.012, cy + size[1] / 2 - 0.012, roof_z(cy) - 0.01, z0), IRON, ch=0.0, flat_bottom=False)
    if hp:
        P.cyl(V(cx - 0.02, cy, z0 + 0.023), V(cx + 0.02, cy, z0 + 0.023), 0.007, segs=6, region=STEEL)
    pivot = V(cx, cy + size[1] / 2, z0)
    if wear == 60 and name == "hatch_cmd":
        P.rotate_axis(V(1, 0, 0), 80, pivot)
    if wear == 25 and name == "hatch_ldr":
        P.rotate_axis(V(1, 0, 0), 95, pivot)
        P.shift(V(0, 0.02, 0))
    if wear == 0:
        P.rotate_axis(V(1, 0, 0), 120 if name == "hatch_cmd" else 70, pivot)
        P.shift(V(0.04 if name == "hatch_cmd" else -0.05, -0.03, 0.02))
    return P



def barrel_part(hp, wear):
    P = Part("barrel", hp, C_GUN)
    steps = 24 if hp else 8
    long = [(0.18, 0.050), (0.30, 0.050), (0.31, 0.040), (0.70, 0.036), (0.72, 0.047), (0.84, 0.047), (0.85, 0.034), (1.00, 0.032)]
    brake = [(1.00, 0.032), (1.01, 0.052), (1.15, 0.052)]
    if wear == 25:
        brake = []
        long = long[:-1] + [(1.00, 0.032)]
    rings = long + brake[1:] if brake else long

    def region(a, b, ra, rb):
        if b > 1.005 and brake:
            return IRON, False
        return (STEEL if hp and ra < 0.04 and b > 0.31 and False else IRON), False

    fs = lathe_y(P, rings, 0.0, C_GUN.z, steps, region, rot=math.pi / steps)
    if hp and brake:
        for k in range(4):
            y = 1.03 + k * 0.03
            for a in range(0, steps, 2):
                ang = a * 2 * math.pi / steps + math.pi / steps
                p = V(0.052 * math.cos(ang), y, C_GUN.z + 0.052 * math.sin(ang))
                P.cyl(p, p + V(0.006 * math.cos(ang), 0, 0.006 * math.sin(ang)), 0.008, 0.006, 6, STEEL)
    if wear == 25:
        P.rotate_axis(V(1, 0, 0), -3.5, C_GUN)
    if wear == 0:
        P.rotate_axis(V(1, 0, 0), -7, C_GUN)
    return P


def collar_part(hp, wear):
    P = Part("mantlet_collar", hp, C_GUN)
    steps = 16 if hp else 8
    prof = [(0.32, 0.098), (0.335, 0.104), (0.36, 0.094), (0.375, 0.074), (0.375, 0.056)]
    fs = lathe_y(P, [(0.32, 0.056)] + prof, 0.0, C_GUN.z, steps, lambda a, b, ra, rb: (LIME if ra > 0.09 and rb > 0.08 else IRON, False), rot=math.pi / steps)
    if not hp:
        bmesh.ops.delete(P.bm, geom=[fs[-2]], context="FACES_ONLY")
    return P



def turret_group_matrix(wear):
    yaw, roll, dx, dy, dz = {100: (0, 0, 0, 0, 0), 60: (8, 0, 0, 0, 0), 25: (-12, 3, 0.012, -0.015, -0.012), 0: (17, 12, 0.10, -0.06, 0.03)}[wear]
    return (Matrix.Translation(C_TURRET + V(dx, dy, dz)) @ Matrix.Rotation(math.radians(roll), 4, "Y")
            @ Matrix.Rotation(math.radians(yaw), 4, "Z") @ Matrix.Translation(-C_TURRET))


def build(hp, wear):
    """Return (list of Part, dict of anchor name -> position)."""
    parts = [hull_part(hp, wear)]
    if wear in (100, 60, 25):
        parts.append(glacis_plate(hp, wear))
    parts += [track_part(hp, -1, wear), track_part(hp, 1, wear), skirt_part(hp, -1, wear), skirt_part(hp, 1, wear)]
    turret = [turret_part(hp, wear), barrel_part(hp, wear), collar_part(hp, wear), stowage_part(hp, -1, wear), stowage_part(hp, 1, wear),
              hatch_part(hp, "hatch_cmd", (0.10, -0.12), (0.13, 0.13), wear), hatch_part(hp, "hatch_ldr", (-0.10, -0.10), (0.15, 0.14), wear)]
    matrix = turret_group_matrix(wear)
    for p in turret:
        p.pivot = matrix @ p.pivot
        p.transform(matrix)
    parts += [p for p in turret if len(p.bm.faces)]
    for i, p in enumerate(parts):
        p.finish(i)
    muzzle = V(0, 1.15 if wear < 25 else 1.0, C_GUN.z)
    gun_end = Matrix.Translation(C_GUN) @ Matrix.Rotation(math.radians({100: 0, 60: 0, 25: -3.5, 0: -7}[wear]), 4, "X") @ Matrix.Translation(-C_GUN)
    anchors = {"anchor_muzzle": matrix @ gun_end @ muzzle, "anchor_dust_L": V(-0.52, -0.55, 0.05), "anchor_dust_R": V(0.52, -0.55, 0.05),
               "anchor_exhaust_L": V(-0.21, -0.63, 0.29), "anchor_exhaust_R": V(0.21, -0.63, 0.29)}
    if wear == 25:
        anchors.update(smoke_engine=V(0.0, -0.45, 0.40), smoke_turret=matrix @ V(0.05, -0.1, 0.62), smoke_track=V(-0.40, 0.2, 0.2))
    if wear == 0:
        anchors.update(smoke_engine=V(0.0, -0.45, 0.40), smoke_turret=matrix @ V(0.0, 0.0, 0.5))
    return parts, anchors
