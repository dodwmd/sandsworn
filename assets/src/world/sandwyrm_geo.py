"""Sandwyrm geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns Part objects (bmesh, world space, +Y forward, z 0 = sand level, tiles) and effect anchors.
The visible form is the surfaced arch: 11 overlapping dorsal plates, a hooded head, two sickle mandibles and a toothed
scoop, over pale flank tissue. The heap of displaced sand is a closed ring that the poses scale out to the line where the
body breaches the sand; at rest it is folded inside the arch, under the plate skirts, because the exported envelope
allows nothing outside the body. Plates are shingled: each plate steps up 0.045 over the one behind it, so no face is
hidden. Poses (sinking, jaws, heap) are node transforms (sandwyrm_poses.py).
Wear 100 / 60 / 25 / 0 is intact, scarred, wounded and carcass. Damage is one cumulative table (no value shrinks), plates
only get lost and the right mandible is snapped down to a stub. Plates are rolled about their own long axis or shifted, never pitched or yawed, so neighbouring shells stay
on their own side of the joint plane and never cut through each other. Face layers: region, team, part (see harvester_geo).
Parts are rebuilt in canonical order by Part.finish, and a part's pivot and markers follow every transform.
"""

import math

from mathutils import Matrix, Vector

from harvester_geo import Part, V, hsh, lerp

HIDE, RIDGE, TISSUE, TOOTH, SAND, RAW = range(6)

CONTROL = (
    (-1.42, 0.16, 0.20), (-1.10, 0.47, 0.34), (-0.70, 0.75, 0.44), (-0.30, 0.85, 0.49), (0.10, 0.79, 0.49),
    (0.45, 0.66, 0.46), (0.80, 0.48, 0.38), (1.02, 0.36, 0.31), (1.22, 0.27, 0.25),
)
SECTION_POINTS_LOW, SECTION_POINTS_HIGH = 15, 41
SECTION_EXPONENT = 2.6
HIGH_STATIONS = (0.08, 0.16, 0.24, 0.32, 0.4, 0.48, 0.56, 0.64, 0.72, 0.8, 0.88, 1.0)
KEEL = 0.025
KEEL_WIDTH = 0.15
SKIRT_Z = 0.10
STEP_H, STEP_W = 0.045, 0.04
RAMP = 0.05
BULGE_H, BULGE_W = 0.014, 0.008
TAIL_Y, NECK_Y, HOOD_Y, STRIP_END_Y = -1.42, 0.80, 1.22, 0.98
PLATE_LENGTHS = (0.19, 0.19, 0.20, 0.21, 0.22, 0.22, 0.22, 0.21, 0.20, 0.19, 0.17)
PLATE_COUNT = len(PLATE_LENGTHS)
NECK_PIVOT = (0.0, NECK_Y, 0.30)
MANDIBLE_PATH = ((0.49, 0.90), (0.51, 1.06), (0.45, 1.22), (0.30, 1.36), (0.05, 1.43))
MANDIBLE_PIVOT_Z = 0.18
SCOOP_HINGE = (0.0, 0.90, 0.07)
SCOOP_HALF_WIDTH = 0.17
HEAP_CENTRE_Y, HEAP_HALF_WIDTH, HEAP_HALF_LENGTH = -0.2, 0.16, 0.45
HEAP_EXPONENT = 2.3
HEAP_PEAK = 0.04
HEAP_PROFILE = ((-0.01, 0.6), (0.012, 1.0), (0.06, 0.4), (0.12, 0.0))
HEAP_POINTS_LOW, HEAP_POINTS_HIGH = 24, 72
BOW_WAVE = 0.3
ANCHOR_REACH = 0.03
CHIP_CENTRE, CHIP_REACH, CHIP_HEIGHT, CHIP_LIFT = 0.55, 0.45, 0.3, 1.0
SHARP_LOW, SHARP_HIGH = 35, 30
NO_SHIFT = (0.0, 0.0, 0.0)
WOUND_ANCHOR_PLATE = 4
PARENT = {"mandible_L": "head", "mandible_R": "head", "scoop": "head"}
GONE_PLATES = {100: (), 60: (), 25: (4, 8), 0: (1, 4, 8, 9)}
CHIPS = {"plate_06": (-1, {60: 0.10, 25: 0.12, 0: 0.14})}
MANDIBLE_CUT = {"mandible_L": {100: 0, 60: 0, 25: 0, 0: 1}, "mandible_R": {100: 0, 60: 1, 25: 2, 0: 4}}
LOW_BLADE_INTERVALS = 6


def plate_bounds():
    edges = [TAIL_Y]
    for length in PLATE_LENGTHS:
        edges.append(edges[-1] + length)
    scale = (NECK_Y - TAIL_Y) / (edges[-1] - TAIL_Y)
    return [TAIL_Y + (e - TAIL_Y) * scale for e in edges]


BOUNDS = plate_bounds()


def plate_name(index):
    return f"plate_{index:02d}"


def catmull(p0, p1, p2, p3, t):
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)


def envelope(y):
    """(height, half width) of the dorsal surface at y."""
    last = len(CONTROL) - 1
    i = next((k for k in range(last) if y <= CONTROL[k + 1][0]), last - 1)
    t = (y - CONTROL[i][0]) / (CONTROL[i + 1][0] - CONTROL[i][0])
    knots = [CONTROL[min(max(k, 0), last)] for k in (i - 1, i, i + 1, i + 2)]
    return tuple(catmull(*(k[c] for k in knots), t) for c in (1, 2))


def skirt_z(y):
    return min(SKIRT_Z, 0.35 * envelope(y)[0])


def section(y, dw, dh, keel, points):
    """One cross-section ring from the left skirt edge over the keel to the right skirt edge."""
    height, width = envelope(y)
    height, width = height + dh, width + dw
    start = math.asin(min(1.0, (skirt_z(y) / height) ** (SECTION_EXPONENT / 2)))
    ring = []
    for i in range(points):
        t = start + (math.pi - 2 * start) * i / (points - 1)
        c, s = math.cos(t), math.sin(t)
        x = -width * math.copysign(abs(c) ** (2 / SECTION_EXPONENT), c)
        z = height * abs(s) ** (2 / SECTION_EXPONENT) + keel * max(0.0, 1.0 - abs(x) / KEEL_WIDTH)
        ring.append(V(x, y, z))
    return ring


def offsets(u):
    """Plate surface offsets (dw, dh) at u 0..1 from the rear lip to the front step."""
    bulge = 4 * u * (1 - u)
    return -STEP_W * u + BULGE_W * bulge, -STEP_H * u + BULGE_H * bulge


def micro(ring, u, hp):
    if not hp or u <= 0.0 or u >= 1.0:
        return ring
    growth = 0.0035 * max(0.0, math.sin(u * math.pi * 6.0)) ** 2
    last = len(ring) - 1
    return [
        V(p.x, p.y, p.z + growth + 0.003 * max(0.0, math.cos(p.x * 57.0)) ** 2 + 0.0022 * (hsh(round(p.x, 3), round(p.y, 3), 1.7) - 0.5))
        if 0 < i < last else p
        for i, p in enumerate(ring)
    ]


class WPart(Part):
    """A part that keeps its pivot and effect markers on the geometry through every transform."""

    def __init__(self, name, hp, pivot=(0.0, 0.0, 0.0)):
        super().__init__(name, hp, pivot)
        self.markers = {}

    def transform(self, matrix):
        super().transform(matrix)
        self.markers = {key: matrix @ point for key, point in self.markers.items()}
        self.pivot = matrix @ self.pivot

    def finish(self, index):
        """Part.finish, then crease the edges above SHARP_DEGREES so the bake does not have to cancel smoothed ramps."""
        super().finish(index)
        for edge in self.bm.edges:
            smooth = len(edge.link_faces) == 2 and edge.calc_face_angle(0.0) < math.radians(SHARP_HIGH if self.hp else SHARP_LOW)
            edge.smooth = smooth
        return self

    def loft(self, rings, region_of):
        """Quads between consecutive rings; band b joins ring b (lower) to ring b+1, point i to i+1."""
        verts = [[self.bm.verts.new(p) for p in ring] for ring in rings]
        for band in range(len(rings) - 1):
            for i in range(len(rings[0]) - 1):
                quad = [verts[band][i], verts[band][i + 1], verts[band + 1][i + 1], verts[band + 1][i]]
                self.face(quad, region_of(band, i))
        return verts


def keel_region(count):
    keel = {count // 2 - 1, count // 2}
    return lambda i: RIDGE if i in keel else HIDE


def points_for(hp):
    return SECTION_POINTS_HIGH if hp else SECTION_POINTS_LOW


def step_rings(yr, hp, pts):
    """The ramp from the lower plate's front step up to this plate's rear lip, as rings at y = yr .. yr + RAMP."""
    low_dw, low_dh = offsets(1.0)
    fractions = (0.0, 1 / 3, 2 / 3, 1.0) if hp else (0.0, 1.0)
    return [
        section(yr + RAMP * t, lerp(low_dw, 0.0, t), lerp(low_dh, 0.0, t), lerp(KEEL * 0.6, KEEL, t), pts) for t in fractions
    ]


def ramp_bands(hp):
    return 3 if hp else 1


def chip_ring(ring, side, depth, u):
    """A V notch bitten out of the skirt on one side: the rim points move inward and up, most at u = CHIP_CENTRE."""
    along = max(0.0, 1.0 - abs(u - CHIP_CENTRE) / CHIP_REACH)
    base = min(p.z for p in ring)
    out = []
    for p in ring:
        weight = along * max(0.0, 1.0 - (p.z - base) / CHIP_HEIGHT) if p.x * side > 0 else 0.0
        out.append(V(p.x - side * depth * weight, p.y, p.z + depth * CHIP_LIFT * weight))
    return out


def plate_rings(index, hp, chip):
    """Rings of one plate: the ramp up from the plate behind, then the surface to its front step."""
    yr, yf = BOUNDS[index - 1] + RAMP, BOUNDS[index]
    pts = points_for(hp)
    rings = step_rings(BOUNDS[index - 1], hp, pts)
    for u in HIGH_STATIONS if hp else (0.5, 1.0):
        dw, dh = offsets(u)
        ring = micro(section(yr + (yf - yr) * u, dw, dh, KEEL * (1 - 0.4 * u), pts), u, hp)
        rings.append(ring if chip is None else chip_ring(ring, chip[0], chip[1], u))
    return rings


def chip_of(name, wear):
    side, depths = CHIPS.get(name, (0, {}))
    return (side, depths[wear]) if wear in depths else None


def plate(index, hp, wear):
    yr = BOUNDS[index - 1]
    part = WPart(plate_name(index), hp, (0.0, yr, skirt_z(yr)))
    keel = keel_region(points_for(hp) - 1)
    steps = ramp_bands(hp)
    rings = plate_rings(index, hp, chip_of(plate_name(index), wear))
    verts = part.loft(rings, lambda band, i: RIDGE if band < steps else keel(i))
    if index == 1:
        part.face(verts[0][::-1], RIDGE)
    return part


def wound(index, hp):
    """Raw tissue that shows where a plate is lost: a shell 0.1 below the plate surface."""
    yr, yf = BOUNDS[index - 1], BOUNDS[index]
    part = WPart(f"wound_{index:02d}", hp, (0.0, yr, skirt_z(yr)))
    pts = points_for(hp)
    rings = []
    for k, u in enumerate((0.08, 0.5, 0.92)):
        jag = 0.012 * (hsh(index, k, 3.1) - 0.5)
        rings.append(section(yr + (yf - yr) * u, -0.09, -0.10 + jag, 0.0, pts))
    verts = part.loft(rings, lambda band, i: RAW)
    if index == 1:
        part.face(verts[0][::-1], RAW)
    if index == WOUND_ANCHOR_PLATE:
        middle = rings[1][pts // 2]
        part.markers["anchor_dust_wound"] = V(0.0, middle.y, middle.z)
    return part


def head(hp):
    part = WPart("head", hp, NECK_PIVOT)
    pts = points_for(hp)
    rings = step_rings(NECK_Y, hp, pts)
    rings += [section(y, 0.0, bulge, KEEL * 0.8, pts) for y, bulge in ((0.94, 0.012), (1.08, 0.014), (HOOD_Y, 0.0))]
    keel = keel_region(pts - 1)
    steps = ramp_bands(hp)
    part.loft(rings, lambda band, i: RIDGE if band < steps else keel(i))
    lip = section(HOOD_Y - 0.015, -0.05, -0.05, 0.0, pts)
    part.loft([section(HOOD_Y, 0.0, 0.0, KEEL * 0.8, pts), lip], lambda band, i: TISSUE)
    part.loft([lip, section(1.0, -0.05, -0.05, 0.0, pts)], lambda band, i: TISSUE)
    part.markers["anchor_bite"] = V(0.0, 1.15, 0.19)
    return part


def path_samples(count):
    knots = [Vector((x, y, 0.0)) for x, y in MANDIBLE_PATH]
    last = len(knots) - 1
    out = []
    for k in range(count):
        s = k / (count - 1)
        i = min(int(s * last), last - 1)
        chosen = [knots[min(max(j, 0), last)] for j in (i - 1, i, i + 1, i + 2)]
        out.append(Vector(tuple(catmull(*(c[a] for c in chosen), s * last - i) for a in range(3))))
    return out


def blade_ring(centre, tangent, s, tooth):
    """Right-hand blade section, closed: inner bottom, inner top, outer top, outer bottom, inner bottom."""
    inward = Vector((-tangent.y, tangent.x, 0.0)).normalized()
    half = lerp(0.085, 0.02, s ** 0.8)
    inner, outer, ridge = centre + inward * (half + tooth), centre - inward * half, centre - inward * half * 0.3
    low, high = lerp(0.06, 0.09, s), lerp(0.32, 0.12, s)
    ring = [V(inner.x, inner.y, low), V(inner.x, inner.y, high * 0.96), V(ridge.x, ridge.y, high),
            V(outer.x, outer.y, low)]
    return [ring[0], ring[1], ring[2], ring[3], ring[0]]


def tooth_depth(station, count, hp):
    """Sawtooth on the cutting edge: alternate stations carry the tooth tips on the blade's tip half."""
    if station < count * 0.35:
        return 0.0
    return 0.04 if (station // (1 if hp else 2)) % 2 == 0 else 0.0


def mirror(ring, side):
    return ring if side > 0 else [V(-p.x, p.y, p.z) for p in ring][::-1]


def mandible(side, hp, wear):
    """Sickle blade hinged on a vertical axis; side -1 is left. Built at rest (closed); a broken tip loses stations."""
    name = "mandible_L" if side < 0 else "mandible_R"
    part = WPart(name, hp, (side * MANDIBLE_PATH[0][0], MANDIBLE_PATH[0][1], MANDIBLE_PIVOT_Z))
    count = 17 if hp else 7
    dropped = round(MANDIBLE_CUT[name][wear] * (count - 1) / LOW_BLADE_INTERVALS)
    points = path_samples(count)[: count - dropped]
    rings = []
    for k, centre in enumerate(points):
        tangent = (points[min(k + 1, len(points) - 1)] - points[max(k - 1, 0)]).normalized()
        rings.append(mirror(blade_ring(centre, tangent, k / (count - 1), tooth_depth(k, count, hp)), side))
    regions = (TOOTH, RIDGE, HIDE, HIDE)
    quads = regions if side > 0 else regions[::-1]
    verts = part.loft(rings, lambda band, i: quads[i])
    part.face(verts[-1][:4], HIDE)
    part.face(verts[0][:4][::-1], HIDE)
    return part


def scoop(hp):
    """Lower jaw plate with a straight comb of teeth on its front edge, hinged across the mouth."""
    part = WPart("scoop", hp, SCOOP_HINGE)
    teeth = 5 if hp else 4
    stations = 2 * teeth + 1
    rings = []
    for k in range(stations):
        x = lerp(-SCOOP_HALF_WIDTH, SCOOP_HALF_WIDTH, k / (stations - 1))
        reach = 1.34 if k % 2 == 1 else 1.28
        rings.append([V(x, 0.90, 0.04), V(x, 1.26, 0.08), V(x, reach, 0.105), V(x, 1.25, 0.13), V(x, 0.90, 0.09)])
    regions = (HIDE, TOOTH, TOOTH, TISSUE)
    verts = part.loft(rings, lambda band, i: regions[i])
    part.face(verts[0][::-1], HIDE)
    part.face(verts[-1], HIDE)
    return part


def trunk_stations(hp):
    ys = [TAIL_Y + 0.02] + BOUNDS[1:] + [STRIP_END_Y]
    wobble = [0.014 if k % 2 == 0 else 0.0 for k in range(len(ys))]
    if not hp:
        return list(zip(ys, wobble))
    out = []
    for (y0, c0), (y1, c1) in zip(zip(ys, wobble), zip(ys[1:], wobble[1:])):
        out += [(lerp(y0, y1, k / 4), lerp(c0, c1, k / 4) + 0.004 * math.sin(k * 1.6)) for k in range(4)]
    return out + [(ys[-1], wobble[-1])]


def trunk(hp):
    """Pale flank tissue under the plate skirts, as two strips and a tail wall."""
    part = WPart("trunk", hp)
    sides = {}
    for side in (-1, 1):
        bottoms, tops = [], []
        for y, c in trunk_stations(hp):
            width = envelope(y)[1]
            bottoms.append(part.bm.verts.new(V(side * (width - 0.06 + c), y, 0.0)))
            tops.append(part.bm.verts.new(V(side * (width - 0.075 + c), y, skirt_z(y))))
        sides[side] = (bottoms, tops)
        for j in range(len(bottoms) - 1):
            ring = [bottoms[j], tops[j], tops[j + 1], bottoms[j + 1]]
            part.face(ring if side < 0 else ring[::-1], TISSUE)
    (bl, tl), (br, tr) = sides[-1], sides[1]
    part.face([bl[0], br[0], tr[0], tl[0]], TISSUE)
    return part


def heap_outline(count):
    """Closed superellipse around the heap centre, counter-clockwise from the right side, with unit outward normals."""
    points = []
    for k in range(count):
        angle = 2 * math.pi * k / count
        c, s = math.cos(angle), math.sin(angle)
        x = HEAP_HALF_WIDTH * math.copysign(abs(c) ** (2 / HEAP_EXPONENT), c)
        y = HEAP_CENTRE_Y + HEAP_HALF_LENGTH * math.copysign(abs(s) ** (2 / HEAP_EXPONENT), s)
        points.append((x, y, s))
    normals = []
    for k in range(count):
        before, after = points[k - 1], points[(k + 1) % count]
        tx, ty = after[0] - before[0], after[1] - before[1]
        norm = math.hypot(tx, ty)
        normals.append((ty / norm, -tx / norm))
    return points, normals


def heap_lumps(angle):
    return 1.0 + 0.15 * math.sin(3 * angle + 0.7) + 0.1 * math.sin(5 * angle + 2.1)


def heap_profile_ring(point, normal, angle):
    x, y, s = point
    peak = HEAP_PEAK * (1.0 + BOW_WAVE * s) * heap_lumps(angle)
    return [V(x + normal[0] * d, y + normal[1] * d, peak * h) for d, h in HEAP_PROFILE]


def heap(hp):
    """The heap of displaced sand: a closed lumpy ring, higher at the bow, peaking next to the body and falling away outward."""
    part = WPart("heap", hp, (0.0, HEAP_CENTRE_Y, 0.0))
    count = HEAP_POINTS_HIGH if hp else HEAP_POINTS_LOW
    points, normals = heap_outline(count)
    angles = [2 * math.pi * k / count for k in range(count)]
    verts = [[part.bm.verts.new(p) for p in heap_profile_ring(pt, nm, a)] for pt, nm, a in zip(points, normals, angles)]
    for k in range(count):
        for band in range(len(HEAP_PROFILE) - 1):
            quad = [verts[k][band], verts[k][band + 1], verts[(k + 1) % count][band + 1], verts[(k + 1) % count][band]]
            part.face(quad, SAND)
    reach_x, reach_y = HEAP_HALF_WIDTH + ANCHOR_REACH, HEAP_HALF_LENGTH + ANCHOR_REACH
    part.markers["anchor_spray_head"] = V(0.0, HEAP_CENTRE_Y + reach_y, 0.0)
    part.markers["anchor_spray_tail"] = V(0.0, HEAP_CENTRE_Y - reach_y, 0.0)
    part.markers["anchor_spray_L"] = V(-reach_x, HEAP_CENTRE_Y, 0.0)
    part.markers["anchor_spray_R"] = V(reach_x, HEAP_CENTRE_Y, 0.0)
    return part


def hinge(index):
    yr = BOUNDS[index - 1]
    return (0.0, yr, skirt_z(yr))


DAMAGE = {
    "plate_02": (hinge(2), {0: (0, -3.0, 0, (0.015, 0.0, -0.012))}),
    "plate_03": (hinge(3), {60: (0, 1.0, 0, NO_SHIFT), 25: (0, 2.5, 0, NO_SHIFT), 0: (0, 5.0, 0, (0.02, 0.0, 0.0))}),
    "plate_05": (hinge(5), {60: (0, -1.5, 0, NO_SHIFT), 25: (0, -4.0, 0, NO_SHIFT), 0: (0, -6.0, 0, NO_SHIFT)}),
    "plate_06": (hinge(6), {25: (0, 3.0, 0, NO_SHIFT), 0: (0, 7.0, 0, NO_SHIFT)}),
    "plate_07": (hinge(7), {60: (0, -2.0, 0, NO_SHIFT), 25: (0, -5.0, 0, NO_SHIFT), 0: (0, -9.0, 0, NO_SHIFT)}),
    "plate_10": (hinge(10), {60: (0, 1.5, 0, NO_SHIFT), 25: (0, 3.5, 0, NO_SHIFT), 0: (0, 4.5, 0, NO_SHIFT)}),
    "plate_11": (hinge(11), {0: (0, -4.0, 0, NO_SHIFT)}),
    "head": (NECK_PIVOT, {25: (0, 0, 0, (0.0, 0.01, -0.01)), 0: (0, 0, 0, (0.0, 0.025, -0.02))}),
    "mandible_L": (
        (-MANDIBLE_PATH[0][0], MANDIBLE_PATH[0][1], MANDIBLE_PIVOT_Z), {25: (0, 0, 5.0, NO_SHIFT), 0: (0, 0, 10.0, NO_SHIFT)}
    ),
    "scoop": (SCOOP_HINGE, {25: (-2.0, 0, 0, NO_SHIFT), 0: (-4.0, 0, 0, NO_SHIFT)}),
}


def about(axis, degrees, origin):
    return Matrix.Translation(Vector(origin)) @ Matrix.Rotation(math.radians(degrees), 4, axis) @ Matrix.Translation(-Vector(origin))


def own_damage(name, wear):
    entry = DAMAGE.get(name)
    if entry is None or wear not in entry[1]:
        return Matrix.Identity(4)
    origin, states = entry
    rx, ry, rz, shift = states[wear]
    matrix = Matrix.Identity(4)
    for axis, degrees in (("X", rx), ("Y", ry), ("Z", rz)):
        if degrees:
            matrix = about(axis, degrees, origin) @ matrix
    return Matrix.Translation(Vector(shift)) @ matrix


def total_damage(name, wear):
    own = own_damage(name, wear)
    parent = PARENT.get(name)
    return own if parent is None else total_damage(parent, wear) @ own


def build(hp, wear):
    gone = GONE_PLATES[wear]
    parts = [heap(hp), trunk(hp)]
    parts += [wound(k, hp) if k in gone else plate(k, hp, wear) for k in range(1, PLATE_COUNT + 1)]
    jaws = [mandible(side, hp, wear) for side in (-1, 1)]
    parts += [head(hp)] + jaws + [scoop(hp)]
    for index, part in enumerate(parts):
        part.transform(total_damage(part.name, wear))
        part.finish(index)
    anchors = {}
    for part in parts:
        anchors.update(part.markers)
    return parts, anchors
