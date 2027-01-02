"""Shared building blocks of the ridge skiff geometry: region ids, the part class, tubes, lofts and cloth slabs.

Every solid is a bmesh in world space (tiles, +Y forward, z up). Face layers: region, team, part (harvester_geo). TEAM is a
property of the region (TEAM and TEAM_HEM). Rig and hull modules build their parts from these.
"""

import math
import os
import sys
from collections import namedtuple

import bmesh
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/tessarine/ridge_skiff_part.py")))
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
from harvester_geo import Part, V

SPAR, CANVAS, CORD, STEEL, RUST, SAGE, SALT, SCORCH, TEAM, TEAM_HEM = range(10)
TEAM_REGIONS = (TEAM, TEAM_HEM)
Loft = namedtuple("Loft", "caps ribs team_span hem", defaults=((SPAR, SPAR), (), None, ()))


def ring_points(centre, frame, radius, segs, offset):
    axis_u, axis_v = frame
    return [centre + (axis_u * math.cos(offset + k * 2 * math.pi / segs) + axis_v * math.sin(offset + k * 2 * math.pi / segs)) * radius
            for k in range(segs)]


class SkiffPart(Part):
    def __init__(self, name, hp, pivot=(0.0, 0.0, 0.0)):
        super().__init__(name, hp, pivot)
        self.markers = {}

    def face(self, verts, region):
        return super().face(verts, region, region in TEAM_REGIONS)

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

    def triangulate(self):
        """Warped quads put their centre off the surface, so the lofted solids are cut into triangles."""
        bmesh.ops.triangulate(self.bm, faces=list(self.bm.faces), quad_method="SHORT_EDGE")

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


def loft(P, stations, regions, spec):
    """Closed solid between equally sized station rings; regions(segment, edge) or regions[edge] is the region of each cross-section
    edge. `spec.ribs` lists stations whose canvas shows the frame (spar); TEAM shows only between the stations of
    `spec.team_span` (first, last) and is canvas outside it, with a hem on the segments listed in `spec.hem`."""
    verts = [[P.bm.verts.new(p) for p in ring] for ring in stations]
    made = []
    for i in range(len(verts) - 1):
        for j in range(len(verts[i])):
            k = (j + 1) % len(verts[i])
            region = regions(i, j) if callable(regions) else regions[j]
            region = SPAR if i in spec.ribs and region == CANVAS else region
            if region == TEAM and spec.team_span and not spec.team_span[0] <= i < spec.team_span[1]:
                region = CANVAS
            region = TEAM_HEM if region == TEAM and i in spec.hem else region
            made.append(P.face([verts[i][j], verts[i][k], verts[i + 1][k], verts[i + 1][j]], region))
    for ring, region, flip in ((verts[0], spec.caps[0], True), (verts[-1], spec.caps[1], False)):
        made.append(P.face(ring[::-1] if flip else ring, region))
    bmesh.ops.recalc_face_normals(P.bm, faces=made)
    return made


def bulge(a, b, amount):
    """Sag of a triangular panel at barycentre (a, b): zero on all three edges, the full amount near the middle."""
    return 27.0 * amount * a * b * (1.0 - a - b)


def slab_triangle(P, corners, cells, amount, thick, regions, hem=False, holes=()):
    """A closed thin cloth slab over a triangle, bowed and thick along the plane normal (the side facing +X): two bowed faces on a
    triangular grid and a wall along every edge that has a cell on one side only (the rim, and the cut edge around a hole cell). `regions` is (faces, rim); a hole cell is ("u" or "d", i, j)."""
    tack, head, clew = corners
    normal = (clew - tack).cross(head - tack).normalized()
    normal = normal if normal.x >= 0 else -normal
    top, bottom = {}, {}
    for i in range(cells + 1):
        for j in range(cells + 1 - i):
            a, b = i / cells, j / cells
            base = tack + (clew - tack) * a + (head - tack) * b
            sag = bulge(a, b, amount)
            top[(i, j)] = P.bm.verts.new(base + normal * (sag + thick / 2))
            bottom[(i, j)] = P.bm.verts.new(base + normal * (sag - thick / 2))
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
        made.append(P.face([top[k] for k in ids], region_of(ids)))
        made.append(P.face([bottom[k] for k in reversed(ids)], region_of(ids)))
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
