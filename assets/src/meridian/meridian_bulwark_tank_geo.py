"""Meridian Bulwark Tank geometry, shared by the low-poly game mesh and the high-poly bake source.

Pure geometry: `build(hp, wear)` returns Part objects (bmesh in world space, +Y forward, tiles) and effect
anchors. `hp=True` adds bevels, panel gaps, bolts, vents, weld seams and chevrons on top of the SAME large
forms, so the baked low-poly matches the high-poly. The Part kit and its canonical element order come from the
harvester modules, so a rebuild is identical in every process. Face layers: region (palette id), team (TEAM
mask), part (index). TEAM sits on the turret body only (roof and both sloped flanks), the one part every wear state keeps.
"""

import math

import bmesh

from mathutils import Matrix

from harvester_geo import CHALK, GLASS, IRON, LIME, OXIDE, RUBBER, SCORCH, SLAG, STEEL, V, box_pts, lerp, rect_pts
from harvester_geo import Part as KitPart

SKIRT_X = (0.51, 0.55)
TRACK_X = (0.35, 0.50)
WHEEL_CX = 0.46
ROAD_YS = (-0.52, -0.30, -0.08, 0.14, 0.36, 0.56)
HULL_TOP = 0.50
TURRET_RING = 0.505
SKIRT_TOP = 0.46
TURRET_C = V(0.0, -0.15, TURRET_RING)
TRUNNION = V(0.0, 0.20, 0.59)
GLACIS_LO = (0.56, 0.22, 0.40)
GLACIS_HI = (0.20, HULL_TOP, 0.35)
GLACIS_NORMAL = V(0.0, GLACIS_LO[0] - GLACIS_HI[0], GLACIS_HI[1] - GLACIS_LO[1]).normalized()
UPPER_PLATES = ((-0.70, -0.10), (-0.06, 0.58))
LOWER_PLATES = ((-0.66, -0.30), (-0.26, 0.10), (0.14, 0.54))
TRACK_PROFILE = ((-0.80, 0.0), (0.72, 0.0), (0.86, 0.06), (0.89, 0.15), (0.80, 0.26), (0.58, 0.30), (-0.60, 0.30), (-0.82, 0.26),
                 (-0.88, 0.15), (-0.86, 0.06))
TURRET_TOP = 0.68
HATCH_Z = 0.725
BARREL_END = {100: 0.88, 60: 0.88, 25: 0.84, 0: 0.56}
MUZZLE_Y = {100: 0.987, 60: 0.987, 25: 0.84, 0: 0.56}
WRECK_TILT = 8
WRECK_LIFT = 0.02
TURRET_YAW = {100: 0.0, 60: 5.0, 25: -11.0}


class Part(KitPart):
    """A kit Part that also tracks its node frame: every transform applied to the geometry moves the pivot frame too."""

    def __init__(self, name, hp, pivot=(0.0, 0.0, 0.0)):
        super().__init__(name, hp, pivot)
        self.frame = Matrix.Translation(self.pivot)

    def transform(self, matrix):
        super().transform(matrix)
        self.frame = matrix @ self.frame


def lathe_along_y(P, profile, centre_z, steps, region_of):
    """Revolve (y, r) points about the Y axis: P.lathe about X, then a quarter turn about Z that leaves the node frame alone."""
    faces = P.lathe(profile, (0.0, 0.0, centre_z), steps, lambda a, b: (region_of(a, b), False))
    bmesh.ops.transform(P.bm, matrix=Matrix.Rotation(math.pi / 2, 4, "Z"), verts=P.bm.verts)
    return faces


def glacis_point(u, v):
    """u across the hull front (0 left .. 1 right), v up the glacis (0 bottom .. 1 top)."""
    y0, z0, x0 = GLACIS_LO
    y1, z1, x1 = GLACIS_HI
    return V(lerp(-x0, x0, u) * (1 - v) + lerp(-x1, x1, u) * v, lerp(y0, y1, v), lerp(z0, z1, v))


def hull_half_width(z):
    """Half width of the sloped hull body at height z."""
    return lerp(0.40, 0.35, (z - 0.22) / (HULL_TOP - 0.22))


def wheel_disc(P, hp, side, cy, cz, r, w):
    h = w / 2
    if hp:
        profile = [(-h, 0.0), (-h, r - 0.012), (-h + 0.006, r), (h - 0.006, r), (h, r - 0.012), (h, r * 0.70), (h - 0.008, r * 0.66),
                   (h - 0.008, r * 0.34), (h + 0.01, r * 0.30), (h + 0.01, 0.0)]
        steps, tyre, hub = 28, 0.7, 0.33
    else:
        profile = [(-h, 0.0), (-h, r), (h, r), (h, 0.0)]
        steps, tyre, hub = 8, 0.6, 0.0

    def region_of(a, b):
        mid = (a[1] + b[1]) / 2
        return RUBBER if mid > r * tyre else (STEEL if mid < r * hub else IRON)

    cx = side * WHEEL_CX
    P.lathe([(side * x, rr) for x, rr in profile], (cx, cy, cz), steps, lambda a, b: (region_of(a, b), False), rot=math.pi / steps)
    if hp:
        for k in range(6):
            ang = k * math.pi / 3
            p0 = V(cx + side * (h + 0.012), cy + r * 0.5 * math.cos(ang), cz + r * 0.5 * math.sin(ang))
            P.cyl(p0, p0 + V(side * 0.008, 0, 0), 0.007, 0.006, 6, STEEL)


def link_plates(P, side, z0, z1):
    x = side * (TRACK_X[1] - 0.0005)
    for k in range(30):
        y = -0.80 + k * 0.054
        P.hexa(box_pts(min(x, x + side * 0.004), max(x, x + side * 0.004), y, y + 0.042, z0, z1), IRON, flat_bottom=False)


def prism(P, profile, x0, x1, outer_region, belt_region, side):
    """Extrude a (y, z) polygon between x0 and x1; the outer end face gets outer_region."""
    lo = [P.bm.verts.new((x0, y, z)) for y, z in profile]
    hi = [P.bm.verts.new((x1, y, z)) for y, z in profile]
    n = len(profile)
    faces = [P.face([lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]], belt_region) for i in range(n)]
    inner, outer = (lo, hi) if side > 0 else (hi, lo)
    faces.append(P.face(inner[::-1], belt_region))
    faces.append(P.face(outer, outer_region))
    bmesh.ops.recalc_face_normals(P.bm, faces=faces)


def track(hp, side, wear):
    tag = "L" if side < 0 else "R"
    P = Part(f"track_{tag}", hp, (side * 0.42, 0.0, 0.0))
    x0, x1 = (TRACK_X[0], TRACK_X[1]) if side > 0 else (-TRACK_X[1], -TRACK_X[0])
    prism(P, TRACK_PROFILE, x0, x1, IRON, RUBBER, side)
    broken = wear == 0 and side < 0
    wheels = [(y, 0.10, 0.092, 0.09) for y in ROAD_YS]
    wheels.append((0.73, 0.15, 0.15, 0.09))
    if not broken:
        wheels.append((-0.725, 0.15, 0.155, 0.09))
    for y, z, r, w in wheels:
        wheel_disc(P, hp, side, y, z, r, w)
    if hp:
        link_plates(P, side, 0.0, 0.026)
        link_plates(P, side, 0.274, 0.30)
    if broken:
        P.rotate("X", -3, V(0, 0.8, 0.0))
    return P


def skirt_plate(hp, side, y0, y1, z0, z1, upper, name):
    P = Part(name, hp, (side * 0.53, (y0 + y1) / 2, z1))
    a, b = (SKIRT_X[0], SKIRT_X[1]) if side > 0 else (-SKIRT_X[1], -SKIRT_X[0])
    if upper:
        lean = -0.04 * side
        pts = rect_pts((a, b, y0, y1), z0, (a + lean, b + lean, y0 + 0.01, y1 - 0.01), z1)
        outer = "R" if side > 0 else "L"
        roles = {outer: SLAG, "T": SLAG, "K": IRON, "F": IRON}
    else:
        pts = rect_pts((a, b, y0, y1), z0, (a, b, y0, y1), z1)
        roles = {"T": IRON, "B": IRON}
    P.hexa(pts, SLAG, roles=roles, flat_bottom=False, panel=0.30, bolts=0.07)
    return P


def hang(P, tilt, hinge_y, hinge_z, drop):
    P.rotate_axis((1, 0, 0), tilt, (0.0, hinge_y, hinge_z))
    P.shift(V(0, 0, -drop))


UPPER_DAMAGE = {
    60: {(-1, 0): (5, "y1", 0.015)},
    25: {(-1, 0): None, (1, 1): (-11, "y0", 0.05)},
    0: {(-1, 0): None, (-1, 1): None, (1, 0): None, (1, 1): (9, "y0", 0.06)},
}
LOWER_DAMAGE = {
    60: {(-1, 0): None, (-1, 1): (6, -0.26, 0.02)},
    25: {(-1, 0): None, (-1, 1): None, (-1, 2): (-14, 0.14, 0.05), (1, 1): None},
    0: {(-1, 0): None, (-1, 1): None, (-1, 2): None, (1, 0): None, (1, 1): None, (1, 2): None},
}


def upper_skirts(hp, wear):
    out = []
    damage = UPPER_DAMAGE.get(wear, {})
    for side in (-1, 1):
        for i, (y0, y1) in enumerate(UPPER_PLATES):
            fate = damage.get((side, i), "intact")
            if fate is None:
                continue
            tag = "L" if side < 0 else "R"
            P = skirt_plate(hp, side, y0, y1, 0.30, SKIRT_TOP, True, f"skirt_up_{tag}{i}")
            if fate != "intact":
                tilt, hinge, drop = fate
                hang(P, tilt, y1 if hinge == "y1" else y0, SKIRT_TOP - 0.03, drop)
            out.append(P)
    return out


def lower_skirts(hp, wear):
    out = []
    damage = LOWER_DAMAGE.get(wear, {})
    for side in (-1, 1):
        for i, (y0, y1) in enumerate(LOWER_PLATES):
            fate = damage.get((side, i), "intact")
            if fate is None:
                continue
            tag = "L" if side < 0 else "R"
            P = skirt_plate(hp, side, y0, y1, 0.17, 0.30, False, f"skirt_lo_{tag}{i}")
            if fate != "intact":
                tilt, hinge_y, drop = fate
                hang(P, tilt, hinge_y, 0.30, drop)
            out.append(P)
    return out


def hull(hp, wear):
    P = Part("hull", hp)
    P.hexa(box_pts(-0.44, 0.44, -0.86, 0.68, 0.08, 0.15), IRON, roles={"F": OXIDE}, ch=0.022, panel=0.3, bolts=0.07)
    P.hexa(box_pts(-0.42, 0.42, -0.83, 0.62, 0.15, 0.22), IRON, ch=0.014, flat_bottom=False, panel=0.3, bolts=0.07)
    body = rect_pts((-0.40, 0.40, -0.80, 0.56), 0.22, (-0.35, 0.35, -0.78, GLACIS_HI[0]), HULL_TOP)
    faces = P.hexa(body, SLAG, roles={"L": IRON, "R": IRON, "K": SLAG}, ch=0.025, flat_bottom=False, panel=0.3, bolts=0.07)
    for sx in (-1, 1):
        P.hexa(box_pts(sx * 0.22 - 0.045, sx * 0.22 + 0.045, 0.62, 0.74, 0.085, 0.16), IRON, flat_bottom=False, bolts=0.05)
    if hp:
        back = faces.get("K")
        if back is not None and back.is_valid:
            P.cut_rect(back, 0.38, 0.62, 0.20, 0.80, 0.010, OXIDE, 0.004)
        chevrons(P)
        lug_z = (0.44, 0.465)
        for sx in (-1, 1):
            x = sx * (hull_half_width(lug_z[0]) + 0.004)
            for y in (-0.5, -0.1, 0.3):
                P.hexa(box_pts(x - 0.006, x + 0.006, y, y + 0.08, *lug_z), STEEL, ch=0.003, flat_bottom=False)
    return P


def chevron_quads(u0, u1, v_top, drop, width):
    """A V chevron on the glacis: two diagonal strokes meeting at the middle."""
    um = (u0 + u1) / 2
    left = [glacis_point(u0, v_top), glacis_point(um, v_top - drop), glacis_point(um, v_top - drop - width), glacis_point(u0, v_top - width)]
    right = [glacis_point(um, v_top - drop), glacis_point(u1, v_top), glacis_point(u1, v_top - width), glacis_point(um, v_top - drop - width)]
    return left, right


def chevrons(P, lift=0.0):
    """Diagonal limewash chevron strokes plus a chalk edge band, laid on the glacis."""
    offset = GLACIS_NORMAL * lift
    for v_top in (0.90, 0.62):
        for u0, u1 in ((0.12, 0.50), (0.50, 0.88)):
            for quad in chevron_quads(u0, u1, v_top, 0.16, 0.08):
                P.plate([point + offset for point in quad], 0.004, LIME, V(0, 1, 0.5))
    for k in range(10):
        u = 0.06 + 0.088 * k
        band = [glacis_point(u, 0.02) + offset, glacis_point(u + 0.044, 0.02) + offset, glacis_point(u + 0.044, 0.07) + offset, glacis_point(u, 0.07) + offset]
        P.plate(band, 0.004, CHALK if k % 2 == 0 else IRON, V(0, 1, 0.5))


def glacis_plate(hp, wear):
    """Bolt-on appliqué on the glacis: the big bright wedge. Hangs off at 25, gone at wreck."""
    P = Part("glacis_plate", hp, glacis_point(0.5, 0.0))
    quad = [glacis_point(0.06, 0.12), glacis_point(0.94, 0.12), glacis_point(0.94, 0.94), glacis_point(0.06, 0.94)]
    P.plate(quad, 0.032, SLAG, V(0, 1, 0.6), ch=0.012, roles={"B": IRON}, bolts=0.09)
    if hp:
        for f in list(P.bm.faces):
            if f.is_valid and f.calc_area() > 0.1 and f.normal.y > 0.4:
                cells = P.split_grid(f, [0, 0.10, 0.90, 1], [0, 0.10, 0.90, 1])
                P.recess([cells[(1, 1)]], 0.004, 0.004)
        chevrons(P, 0.03)
    if wear == 25:
        P.rotate_axis(GLACIS_NORMAL, 14, glacis_point(0.04, 0.12))
        P.shift(V(0, 0.03, -0.045))
    return P


def deck(hp, wear):
    P = Part("deck", hp)
    P.hexa(rect_pts((-0.30, 0.30, -0.80, -0.56), 0.47, (-0.29, 0.29, -0.79, -0.58), TURRET_RING), IRON, roles={"T": SLAG}, ch=0.014,
           flat_bottom=False, bolts=0.06)
    if hp:
        top = max((f for f in P.bm.faces if f.normal.z > 0.9), key=lambda f: f.calc_area())
        P.slots(top, 7, 0.012, GLASS, u=(0.06, 0.94), v=(0.08, 0.92))
    return P


STOWAGE_DAMAGE = {60: (7, 0.03, 0.0), 25: (15, 0.05, -0.03)}


def stowage(hp, wear):
    """Rear bin below the turret ring and the barrel line, so a full turret turn never touches it."""
    P = Part("stowage", hp, (0.0, -0.83, 0.40))
    pts = rect_pts((-0.10, 0.10, -0.87, -0.78), 0.33, (-0.09, 0.09, -0.85, -0.78), 0.46)
    P.hexa(pts, SLAG, ch=0.016, flat_bottom=False, bolts=0.06)
    if hp:
        for f in list(P.bm.faces):
            if f.is_valid and f.calc_area() > 0.015 and (f.normal.z > 0.9 or f.normal.y < -0.5):
                cells = P.split_grid(f, [0, 0.12, 0.88, 1], [0, 0.14, 0.86, 1])
                P.recess([cells[(1, 1)]], 0.004, 0.004)
    if wear in STOWAGE_DAMAGE:
        degrees, sideways, drop = STOWAGE_DAMAGE[wear]
        P.rotate("Z", degrees)
        P.shift(V(sideways, 0.0, drop))
    return P


def exhausts(hp, wear):
    P = Part("exhaust", hp)
    for sx in (-1, 1):
        P.cyl(V(sx * 0.22, -0.80, 0.30), V(sx * 0.22, -0.905, 0.30), 0.042, 0.048, 16 if hp else 8, region=IRON)
        if hp:
            P.cyl(V(sx * 0.22, -0.905, 0.30), V(sx * 0.22, -0.909, 0.30), 0.03, segs=12, region=SCORCH)
            for k in range(4):
                a = k * math.pi / 2
                p0 = V(sx * 0.22 + 0.046 * math.cos(a), -0.835, 0.30 + 0.046 * math.sin(a))
                P.cyl(p0, p0 + V(0.005 * math.cos(a), 0, 0.005 * math.sin(a)), 0.007, segs=6, region=STEEL)
    return P


def turret_side_slits(P):
    for sx in (-1, 1):
        flanks = [f for f in P.bm.faces if f.is_valid and f.normal.x * sx > 0.9 and 0.008 < f.calc_area() < 0.02 and f.calc_center_median().z > 0.54]
        if flanks:
            P.slots(max(flanks, key=lambda f: f.calc_area()), 3, 0.005, GLASS, u=(0.1, 0.9), v=(0.15, 0.85))


def turret_roof_lugs(P):
    for sx in (-1, 1):
        for y in (-0.32, -0.12, 0.06):
            P.hexa(box_pts(sx * 0.30 - 0.012, sx * 0.30 + 0.012, y, y + 0.08, 0.64, 0.665), STEEL, ch=0.003, flat_bottom=False)


def turret(hp, wear):
    P = Part("turret", hp, TURRET_C)
    P.hexa(box_pts(-0.385, 0.385, -0.52, 0.19, TURRET_RING, TURRET_RING + 0.03), IRON, flat_bottom=False, bolts=0.07)
    body = rect_pts((-0.36, 0.36, -0.50, 0.16), TURRET_RING, (-0.28, 0.28, -0.42, 0.10), TURRET_TOP)
    zone = (SLAG, True)
    P.hexa(body, SLAG, roles={face: zone for face in "TLR"}, ch=0.026, flat_bottom=False, bolts=0.07)
    bustle = rect_pts((-0.26, 0.26, -0.64, -0.46), TURRET_RING + 0.03, (-0.21, 0.21, -0.60, -0.43), TURRET_TOP - 0.02)
    P.hexa(bustle, SLAG, ch=0.02, flat_bottom=False, bolts=0.06)
    P.hexa(box_pts(-0.205, -0.085, -0.02, 0.07, TURRET_TOP, TURRET_TOP + 0.045), IRON, ch=0.01, flat_bottom=False)
    for sx in (-1, 1):
        x0, x1 = (0.358, 0.392) if sx > 0 else (-0.392, -0.358)
        P.hexa(box_pts(x0, x1, 0.0, 0.18, TURRET_RING + 0.02, TURRET_RING + 0.15), IRON, flat_bottom=False, panel=0.3, bolts=0.06)
    P.cyl(V(0.12, -0.22, TURRET_TOP), V(0.12, -0.22, HATCH_Z), 0.06, segs=20 if hp else 8, region=IRON, caps=False)
    if hp:
        turret_side_slits(P)
        turret_roof_lugs(P)
    return P


def hatch(hp, wear):
    P = Part("hatch", hp, (0.12, -0.27, HATCH_Z))
    P.cyl(V(0.12, -0.22, HATCH_Z), V(0.12, -0.22, HATCH_Z + 0.02), 0.056, segs=20 if hp else 8, region=SLAG)
    if hp:
        P.cyl(V(0.12, -0.22, HATCH_Z + 0.02), V(0.12, -0.22, HATCH_Z + 0.026), 0.014, segs=8, region=STEEL)
    if wear == 60:
        P.rotate("X", 68)
    return P


def mantlet(hp, wear):
    P = Part("mantlet", hp, TRUNNION)
    pts = rect_pts((-0.20, 0.20, 0.10, 0.27), TURRET_RING, (-0.17, 0.17, 0.10, 0.22), TURRET_TOP - 0.01)
    P.hexa(pts, SLAG, roles={"K": IRON}, ch=0.022, flat_bottom=False, bolts=0.06)
    if hp:
        P.cyl(V(0, 0.2, TRUNNION.z), V(0, 0.2705, TRUNNION.z), 0.065, segs=20, region=IRON)
    return P


def barrel_profile(hp, wear):
    y1 = BARREL_END[wear]
    if hp:
        shaft = [(0.10, 0.052), (0.30, 0.052), (0.30, 0.058), (0.36, 0.058), (0.36, 0.046), (0.48, 0.046), (0.50, 0.056), (0.60, 0.056),
                 (0.62, 0.046), (y1, 0.046)]
    else:
        shaft = [(0.10, 0.052), (0.34, 0.052), (0.34, 0.046), (y1, 0.046)]
    if wear in (100, 60):
        brake = [(y1, 0.066), (0.987, 0.066), (0.987, 0.040), (0.982, 0.040), (0.982, 0.0)] if hp else [(y1, 0.066), (0.987, 0.066), (0.987, 0.0)]
        return shaft + brake
    return shaft + [(y1, 0.0)]


def barrel_vent_slits(P):
    for k in range(4):
        y = 0.89 + k * 0.025
        for x in (0.066, -0.066):
            P.hexa(box_pts(x - 0.004, x + 0.004, y, y + 0.012, TRUNNION.z - 0.03, TRUNNION.z + 0.03), GLASS, flat_bottom=False)


def barrel(hp, wear):
    P = Part("barrel", hp, TRUNNION)
    lathe_along_y(P, barrel_profile(hp, wear), TRUNNION.z, 16 if hp else 8, lambda a, b: IRON if a[1] < 0.062 else STEEL)
    if hp and wear in (100, 60):
        barrel_vent_slits(P)
    P.transform(barrel_tilt(wear))
    return P


def rotation_about(axis, degrees, origin):
    return Matrix.Translation(origin) @ Matrix.Rotation(math.radians(degrees), 4, axis) @ Matrix.Translation(-origin)


def barrel_tilt(wear):
    if wear == 0:
        return rotation_about("X", -12, V(0, 0.2, TRUNNION.z))
    if wear == 25:
        return rotation_about("X", -4, TRUNNION)
    return Matrix.Identity(4)


def turret_matrix(wear):
    if wear == 0:
        tumble = rotation_about("Y", WRECK_TILT, V(0.31, -0.15, HULL_TOP))
        return Matrix.Translation(V(0.07, -0.05, WRECK_LIFT)) @ rotation_about("Z", -24, TURRET_C) @ tumble
    return rotation_about("Z", TURRET_YAW[wear], TURRET_C)


def hull_parts(hp, wear):
    """Static parts: the node sits at the pivot with no rotation, so only the turret group carries rotated frames."""
    parts = [hull(hp, wear), deck(hp, wear), exhausts(hp, wear), track(hp, -1, wear), track(hp, 1, wear)]
    if wear > 0:
        parts += [stowage(hp, wear), glacis_plate(hp, wear)]
    parts += upper_skirts(hp, wear) + lower_skirts(hp, wear)
    for part in parts:
        part.frame = Matrix.Translation(part.pivot)
    return parts


def turret_parts(hp, wear):
    parts = [turret(hp, wear), mantlet(hp, wear), barrel(hp, wear)]
    if wear in (100, 60):
        parts.append(hatch(hp, wear))
    for part in parts:
        part.transform(turret_matrix(wear))
    return parts


def anchors_for(wear):
    on_turret = turret_matrix(wear)
    muzzle = on_turret @ barrel_tilt(wear) @ V(0.0, MUZZLE_Y[wear], TRUNNION.z)
    anchors = {"anchor_muzzle": muzzle, "anchor_exhaust_L": V(-0.22, -0.91, 0.30), "anchor_exhaust_R": V(0.22, -0.91, 0.30),
               "anchor_dust_L": V(-0.44, 0.78, 0.05), "anchor_dust_R": V(0.44, 0.78, 0.05)}
    if wear == 25:
        anchors.update(smoke_engine=V(0.0, -0.74, 0.54), smoke_turret=on_turret @ V(-0.1, -0.2, 0.76), smoke_glacis=V(0.0, 0.3, 0.50))
    if wear == 0:
        anchors.update(smoke_engine=V(0.0, -0.74, 0.54), smoke_turret=on_turret @ V(0.05, -0.2, 0.76))
    return anchors


def build(hp, wear):
    """Return (list of Part, dict of anchor name -> position) for wear in 100/60/25/0 (0 = wreck)."""
    parts = hull_parts(hp, wear) + turret_parts(hp, wear)
    for index, part in enumerate(parts):
        part.finish(index)
    return parts, anchors_for(wear)
