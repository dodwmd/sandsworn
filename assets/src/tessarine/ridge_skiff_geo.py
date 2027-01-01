"""Tessarine ridge skiff geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns Part objects (bmesh, world space, +Y forward, z up, tiles) and effect anchors. Every part is built
at rest: the parts that animate or bend (sail, jib, launcher mount, runners) take their damage as a node transform
from ridge_skiff_states, so only the parts whose shape really changes (jib holes, scorched stubs) are rebuilt per state.

Height budget (tiles, the class box is 0.50 high): 0.00-0.15 air under the middle of each arched runner (T4), the runner
tube 0.15 thick above it (centre 0.225 at the middle, 0.075 at the contacts), hull belly 0.16, well floor 0.20, gunwale rim
0.31, sponson top 0.40, launcher top 0.46, mast head 0.50. The TEAM sail stands from 0.25 to 0.50: 0.25 tall.
Face layers: region, team, part (harvester_geo). Every finished part is rebuilt in canonical element order.
"""

import math
import os
import sys

import bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/tessarine/ridge_skiff_geo.py")))
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import ridge_skiff_states as states
from harvester_geo import Part, V, lerp

SPAR, CANVAS, CORD, STEEL, RUST, SAGE, SALT, SCORCH, TEAM, TEAM_HEM = range(10)

HALF_WIDTH = 0.35
RUNNER_X = 0.20
RUNNER_APOTHEM = 0.075
RUNNER_Y0, RUNNER_Y1 = -0.47, 0.43
AIR_UNDER_MIDDLE = 0.15
HULL_BELLY, HULL_TOP, WELL_FLOOR = 0.16, 0.31, 0.20
MAST_Y, MAST_TOP = 0.10, 0.50
SAIL_FOOT_Z = 0.25
SAIL_CLEW_Y = -0.335
SAIL_BULGE = 0.05
SLAB = 0.04
MUZZLE_Y, BARREL_Z, BARREL_R = 0.55, 0.385, 0.035
MOUNT_Y0, MOUNT_Y1 = 0.23, 0.38
FLOAT_Y = (-0.25, 0.30)
FLOAT_STATIONS = (0.0, 0.14, 0.3, 0.5, 0.7, 0.86, 1.0)
FLOAT_SCALE = (0.5, 0.82, 0.96, 1.0, 0.96, 0.82, 0.45)
FLOAT_RIBS = (1, 4)
JIB_HEAD_X, JIB_TACK = -0.07, (-0.245, 0.24, 0.395)
JIB_FOOT_Z = 0.38


def ring_points(centre, frame, radius, segs, offset):
    axis_u, axis_v = frame
    return [centre + (axis_u * math.cos(offset + k * 2 * math.pi / segs) + axis_v * math.sin(offset + k * 2 * math.pi / segs)) * radius
            for k in range(segs)]


class SkiffPart(Part):
    def __init__(self, name, hp, pivot=(0.0, 0.0, 0.0)):
        super().__init__(name, hp, pivot)
        self.markers = {}

    def face(self, verts, region, team=False):
        return super().face(verts, TEAM if team and region != TEAM_HEM else region, team)

    def transform(self, matrix):
        super().transform(matrix)
        self.markers = {key: matrix @ point for key, point in self.markers.items()}
        self.pivot = matrix @ self.pivot

    def tube(self, rings, region_of, cap_start=True, cap_end=True):
        """Closed tube through equally sized vertex rings; region_of(segment index) picks each segment's region."""
        verts = [[self.bm.verts.new(p) for p in ring] for ring in rings]
        made = []
        for i in range(len(verts) - 1):
            count = len(verts[i])
            for k in range(count):
                j = (k + 1) % count
                made.append(self.face([verts[i][k], verts[i][j], verts[i + 1][j], verts[i + 1][k]], region_of(i)))
        caps = {}
        if cap_start:
            caps["start"] = self.face(verts[0][::-1], region_of(0))
        if cap_end:
            caps["end"] = self.face(verts[-1], region_of(len(verts) - 2))
        bmesh.ops.recalc_face_normals(self.bm, faces=made + list(caps.values()))
        return caps

    def drop_face_of(self, face):
        bmesh.ops.delete(self.bm, geom=[face], context="FACES_ONLY")


def straight_tube(P, start, end, apothem, segs, region, rot=0.0):
    """A regular-polygon tube between two points; `apothem` is half the across-flats width."""
    start, end = Vector(start), Vector(end)
    basis = (end - start).normalized().to_track_quat("Z", "Y").to_matrix()
    frame = (basis @ V(1, 0, 0), basis @ V(0, 1, 0))
    radius = apothem / math.cos(math.pi / segs)
    rings = [ring_points(p, frame, radius, segs, rot) for p in (start, end)]
    return P.tube(rings, lambda i: region)


def runner_centre(y):
    """Centre line of the arched runner: 0.15 of air under the middle, the contacts at the two ends."""
    mid, half = (RUNNER_Y0 + RUNNER_Y1) / 2, (RUNNER_Y1 - RUNNER_Y0) / 2
    t = (y - mid) / half
    return RUNNER_APOTHEM + AIR_UNDER_MIDDLE * (1.0 - t * t), -2 * AIR_UNDER_MIDDLE * t / half


def runner_rings(side, hp):
    """Hexagonal (low) or round (high) rings with a flat underside, perpendicular to the arch; the end rings rest on z 0."""
    count = 25 if hp else 9
    segs = 16 if hp else 8
    rings = []
    for i in range(count):
        y = lerp(RUNNER_Y0, RUNNER_Y1, i / (count - 1))
        z, slope = runner_centre(y)
        tangent = V(0, 1, slope).normalized()
        normal = V(0, -tangent.z, tangent.y)
        radius = RUNNER_APOTHEM / (1.0 if hp else math.cos(math.pi / segs))
        rings.append(ring_points(V(side * RUNNER_X, y, z), (V(1, 0, 0), normal), radius, segs, math.pi / segs - math.pi / 2))
    for ring in (rings[0], rings[-1]):
        lift = -min(p.z for p in ring)
        for p in ring:
            p.z += lift
    return rings


def runner(hp, side):
    tag = "L" if side < 0 else "R"
    P = SkiffPart(f"runner_{tag}", hp, (side * RUNNER_X, RUNNER_Y0, 0.0))
    last = (25 if hp else 9) - 1
    P.tube(runner_rings(side, hp), lambda i: STEEL if i in (0, last - 1) else SPAR)
    P.markers[f"anchor_dust_{tag}"] = V(side * RUNNER_X, RUNNER_Y0 + 0.03, 0.06)
    return P


BOW_Y = (0.22, 0.38)
STERN_Y = (-0.53, -0.38)
FLOOR_HALF_WIDTH = 0.12


HULL_STATIONS = (
    (STERN_Y[0], 0.105, 0.115, HULL_TOP),
    (STERN_Y[1], 0.13, 0.14, HULL_TOP),
    (STERN_Y[1], FLOOR_HALF_WIDTH, FLOOR_HALF_WIDTH, WELL_FLOOR),
    (BOW_Y[0], FLOOR_HALF_WIDTH, FLOOR_HALF_WIDTH, WELL_FLOOR),
    (BOW_Y[0], 0.13, 0.14, HULL_TOP),
    (BOW_Y[1], 0.07, 0.08, HULL_TOP),
)
HULL_STEP_SEGMENTS = (1, 3)
FLOOR_SEGMENT = 2


def hull_ring(y, half_bottom, half_top, top):
    return [V(-half_bottom, y, HULL_BELLY), V(half_bottom, y, HULL_BELLY), V(half_top, y, top), V(-half_top, y, top)]


def hull_region(segment, edge):
    """Bottom and top edges show the frame, the floor between the blocks is hide, the rest is canvas."""
    if edge == 0 or (edge == 2 and segment not in HULL_STEP_SEGMENTS and segment != FLOOR_SEGMENT):
        return SPAR
    return CORD if segment == FLOOR_SEGMENT else CANVAS


def hull(hp):
    """Stern block, hide floor and bow block as one closed stepped solid: the runners are the gunwales."""
    P = SkiffPart("hull", hp, (0.0, 0.0, HULL_BELLY))
    P.markers["smoke_hull"] = V(0.0, -0.45, HULL_TOP + 0.02)
    loft(P, [hull_ring(*station) for station in HULL_STATIONS], hull_region, (TEAM, TEAM))
    return P


def loft(P, stations, regions, caps=(SPAR, SPAR), ribs=(), team_span=None):
    """Closed solid between equally sized station rings; regions[j] (or regions(segment, j)) is the region of cross-section edge j, and the
    skin between the stations listed in `ribs` shows the frame (spar) except where it is TEAM. TEAM only shows between
    the stations of `team_span` (first, last); outside it the TEAM edge is canvas."""
    verts = [[P.bm.verts.new(p) for p in ring] for ring in stations]
    made = []
    for i in range(len(verts) - 1):
        for j in range(len(verts[i])):
            k = (j + 1) % len(verts[i])
            region = regions(i, j) if callable(regions) else regions[j]
            region = SPAR if i in ribs and region == CANVAS else region
            if region == TEAM and team_span and not team_span[0] <= i < team_span[1]:
                region = CANVAS
            made.append(P.face([verts[i][j], verts[i][k], verts[i + 1][k], verts[i + 1][j]], region, region == TEAM))
    for ring, region, flip in ((verts[0], caps[0], True), (verts[-1], caps[1], False)):
        made.append(P.face(ring[::-1] if flip else ring, region, region == TEAM))
    bmesh.ops.recalc_face_normals(P.bm, faces=made)
    return made


FLOAT_SECTION = ((0.19, 0.25), (0.33, 0.25), (0.35, 0.29), (0.285, 0.40), (0.21, 0.40), (0.19, 0.33))
FLOAT_CENTRE = (0.27, 0.325)
STUB_Y, STUB_SQUASH = (-0.10, 0.12), 0.7
FLOAT_TEAM_SPAN = (2, 4)
FLOAT_REGIONS = (CANVAS, CANVAS, TEAM, CANVAS, CANVAS, CANVAS)


def float_pod(hp, side, variant):
    tag = "L" if side < 0 else "R"
    stub = variant == "stub"
    P = SkiffPart(f"float_{tag}", hp, (side * FLOAT_CENTRE[0], 0.0, FLOAT_CENTRE[1]))
    y0, y1 = STUB_Y if stub else FLOAT_Y
    squash = STUB_SQUASH if stub else 1.0
    stations = []
    for frac, scale in zip(FLOAT_STATIONS, FLOAT_SCALE):
        s = scale * squash
        stations.append([V(side * (FLOAT_CENTRE[0] + (x - FLOAT_CENTRE[0]) * s), lerp(y0, y1, frac), FLOAT_CENTRE[1] + (z - FLOAT_CENTRE[1]) * s)
                         for x, z in FLOAT_SECTION])
    regions = tuple(SCORCH if stub and r == CANVAS else r for r in FLOAT_REGIONS)
    loft(P, stations, regions, (SCORCH if stub else SPAR,) * 2, () if stub else FLOAT_RIBS, FLOAT_TEAM_SPAN)
    return P


def mast(hp):
    P = SkiffPart("mast", hp, (0.0, MAST_Y, WELL_FLOOR))
    caps = straight_tube(P, (0.0, MAST_Y, WELL_FLOOR), (0.0, MAST_Y, MAST_TOP), RUNNER_APOTHEM, 16 if hp else 6, SPAR, math.pi / 6)
    P.drop_face_of(caps["start"])
    return P


def sail_outline():
    """Tack on the mast foot, head on the mast top, clew aft along the well floor."""
    return V(0.0, MAST_Y, SAIL_FOOT_Z), V(0.0, MAST_Y, MAST_TOP), V(0.0, SAIL_CLEW_Y, SAIL_FOOT_Z)


def bulge(a, b, amount):
    """Sag of a triangular panel at barycentre (a, b): zero on all three edges, the full amount near the middle."""
    return 27.0 * amount * a * b * (1.0 - a - b)


def slab_triangle(P, corners, cells, amount, thick, regions, team, hem=False, holes=()):
    """A closed thin cloth slab over a triangle: two bowed faces on a triangular grid and a wall along every edge that has a
    cell on one side only (the rim, and the cut edge around a hole cell). `regions` is (faces, rim); a hole cell is ("u" or "d", i, j)."""
    tack, head, clew = corners
    top, bottom = {}, {}
    for i in range(cells + 1):
        for j in range(cells + 1 - i):
            a, b = i / cells, j / cells
            base = tack + (clew - tack) * a + (head - tack) * b
            sag = bulge(a, b, amount)
            top[(i, j)] = P.bm.verts.new(base + V(sag + thick / 2, 0, 0))
            bottom[(i, j)] = P.bm.verts.new(base + V(sag - thick / 2, 0, 0))
    faces_region, rim_region = regions
    made = []

    def region_of(ids):
        on_edge = hem and any(i == 0 or j == 0 or i + j == cells for i, j in ids)
        return TEAM_HEM if on_edge else faces_region

    present = [(kind, i, j, ids) for i in range(cells) for j in range(cells - i) for kind, ids in cell_sets(i, j, cells) if (kind, i, j) not in holes]
    edge_count = {}
    for *_, ids in present:
        for p, q in zip(ids, ids[1:] + ids[:1]):
            edge_count.setdefault(frozenset((p, q)), []).append((p, q))
    for *_, ids in present:
        made.append(P.face([top[k] for k in ids], region_of(ids), team))
        made.append(P.face([bottom[k] for k in reversed(ids)], region_of(ids), team))
    for pairs in edge_count.values():
        if len(pairs) == 1:
            p, q = pairs[0]
            made.append(P.face([top[p], top[q], bottom[q], bottom[p]], rim_region))
    bmesh.ops.recalc_face_normals(P.bm, faces=made)
    return made


def cell_sets(i, j, cells):
    yield "u", [(i, j), (i + 1, j), (i, j + 1)]
    if i + j < cells - 1:
        yield "d", [(i + 1, j), (i + 1, j + 1), (i, j + 1)]


def sail(hp, variant):
    P = SkiffPart("sail", hp, (0.0, MAST_Y, WELL_FLOOR))
    tack, head, clew = sail_outline()
    if variant == "stub":
        head = tack + V(0.0, 0.0, 0.07)
        clew = tack + V(0.0, -0.13, 0.0)
    amount = 0.012 if variant == "stub" else SAIL_BULGE
    stub = variant == "stub"
    slab_triangle(P, (tack, head, clew), 8 if hp else 4, amount, SLAB, (TEAM, SCORCH if stub else SALT), True, hem=hp and not stub)
    return P


JIB_HOLES = (("u", 2, 0),)


def jib(hp, variant):
    """Cloth from the mast head to the port float nose: luff along the mast, tack lashed to the float."""
    head = V(JIB_HEAD_X, MAST_Y + 0.03, MAST_TOP - 0.005)
    P = SkiffPart("jib", hp, tuple(head))
    corners = (V(*JIB_TACK), head, V(JIB_HEAD_X, MAST_Y + 0.03, JIB_FOOT_Z))
    holes = JIB_HOLES if variant == "holed" else ()
    slab_triangle(P, corners, 3, -0.02, SLAB, (SAGE, SAGE), False, holes=holes)
    return P


def mount(hp):
    P = SkiffPart("mount", hp, (0.0, (MOUNT_Y0 + MOUNT_Y1) / 2, HULL_TOP))
    P.hexa([V(-0.08, MOUNT_Y0, HULL_TOP), V(0.08, MOUNT_Y0, HULL_TOP), V(0.08, MOUNT_Y1, HULL_TOP), V(-0.08, MOUNT_Y1, HULL_TOP),
            V(-0.075, MOUNT_Y0, HULL_TOP + 0.15), V(0.075, MOUNT_Y0, HULL_TOP + 0.15), V(0.075, MOUNT_Y1, HULL_TOP + 0.15),
            V(-0.075, MOUNT_Y1, HULL_TOP + 0.15)], SPAR, roles={"F": RUST, "T": STEEL}, ch=0.012, flat_bottom=False)
    return P


def barrel(hp):
    P = SkiffPart("barrel", hp, (0.0, MOUNT_Y1, BARREL_Z))
    P.markers["anchor_muzzle"] = V(0.0, MUZZLE_Y, BARREL_Z)
    segs = 16 if hp else 8
    start = straight_tube(P, (0.0, MOUNT_Y1, BARREL_Z), (0.0, MUZZLE_Y - 0.04, BARREL_Z), BARREL_R, segs, STEEL)
    P.drop_face_of(start["start"])
    straight_tube(P, (0.0, MUZZLE_Y - 0.04, BARREL_Z), (0.0, MUZZLE_Y, BARREL_Z), BARREL_R + 0.008, segs, SPAR)
    return P


def parts_for(hp, wear):
    """Every part standing at this wear state, in a fixed order."""
    made = [hull(hp), runner(hp, -1), runner(hp, 1), float_pod(hp, -1, states.variant(wear, "float_L")), float_pod(hp, 1, states.variant(wear, "float_R"))]
    made.append(sail(hp, states.variant(wear, "sail")))
    optional = (("mast", mast), ("jib", lambda h: jib(h, states.variant(wear, "jib"))))
    made += [build_part(hp) for name, build_part in optional if not states.is_gone(wear, name)]
    return made + [mount(hp), barrel(hp)]


def node_matrix(part, wear):
    """World matrix of the part's node transform: rotations about its pivot in X, Y, Z order, then the shift."""
    rx, ry, rz, shift = states.node_entry(part.name, wear)
    pivot = Vector(part.pivot)
    matrix = Matrix.Identity(4)
    for axis, degrees in (("Z", rz), ("Y", ry), ("X", rx)):
        matrix = matrix @ Matrix.Rotation(math.radians(degrees), 4, axis)
    return Matrix.Translation(Vector(shift)) @ Matrix.Translation(pivot) @ matrix @ Matrix.Translation(-pivot)


def node_transforms(parts, wear):
    return {part.name: node_matrix(part, wear) for part in parts if part.name in states.NODE}


def build(hp, wear):
    parts = parts_for(hp, wear)
    for index, part in enumerate(parts):
        part.finish(index)
    anchors = {}
    for part in parts:
        anchors.update(part.markers)
    anchors["smoke_hull"] = anchors.get("smoke_hull", V(0.0, -0.30, HULL_TOP + 0.02))
    return parts, anchors
