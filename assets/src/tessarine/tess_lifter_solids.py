"""Solids of the Tessarine lifter on top of tess_kit.TPart: rings revolved about a vertical axis and cambered vane prisms.

`revolve_z` takes a closed (radius, z) polygon and sweeps it about the vertical axis through (cx, cy), a full turn or an arc with
both ends capped (a scorched stub). The ring guard is a polygon tube swept this way and its lip sleeve a wedge swept the same way.
"""

import math

import bmesh
from mathutils import Matrix, Vector

import tess_palette as pal
from harvester_geo import V
from tess_kit import TPart

TEAM_REGIONS = (pal.TEAM, pal.HIDDEN_TEAM)


class LiftPart(TPart):
    def revolve_z(self, loop, centre, steps, region, sweep=None, cap_region=None):
        """Closed solid swept from the (radius, z) polygon `loop`; `sweep` = (start turn, span in turns, segments) of an open sweep, else a full turn of `steps`; the
        two end caps of an open sweep take `cap_region`, by default the first edge's region.

        `region` is one id or one id per loop edge (edge k joins loop point k to k + 1); the TEAM flag follows the id."""
        cx, cy = centre
        start, span, arc = (0.0, 1.0, None) if sweep is None else sweep
        segments = steps if arc is None else arc
        count = segments if arc is None else arc + 1
        angles = [2 * math.pi * (start + span * k / segments) for k in range(count)]
        rings = [[self.bm.verts.new((cx + r * math.cos(a), cy + r * math.sin(a), z)) for a in angles] for r, z in loop]
        edge_regions = list(region) if isinstance(region, (list, tuple)) else [region] * len(loop)
        faces = []
        for edge, (a, b) in enumerate(zip(rings, rings[1:] + rings[:1])):
            for k in range(count if arc is None else arc):
                k2 = (k + 1) % count
                faces.append(self.face([a[k], a[k2], b[k2], b[k]], edge_regions[edge], edge_regions[edge] in TEAM_REGIONS))
        if arc is not None:
            cap = edge_regions[0] if cap_region is None else cap_region
            faces.append(self.face([ring[0] for ring in rings][::-1], cap, cap in TEAM_REGIONS))
            faces.append(self.face([ring[-1] for ring in rings], cap, cap in TEAM_REGIONS))
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        return faces

    def prism(self, rings, matrix, region):
        """Closed solid through matching point rings (root first) with every point moved by `matrix`; the two end rings are capped."""
        verts = [[self.bm.verts.new(matrix @ p) for p in ring] for ring in rings]
        count = len(rings[0])
        faces = [self.face([a[k], a[(k + 1) % count], b[(k + 1) % count], b[k]], region) for a, b in zip(verts, verts[1:]) for k in range(count)]
        faces += [self.face(verts[0][::-1], region), self.face(verts[-1], region)]
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        return faces


def vane_rings(x0, x1, half_root, half_tip, thick):
    """Root and tip sections of a vane that narrows from `half_root` at x0 to `half_tip` at x1: a flat underside and a cambered top
    whose crest sits a third of the chord back from the leading edge."""
    z0, z1 = -thick / 2, thick / 2
    return [[V(x, -half, z0), V(x, half, z0), V(x, -half / 3, z1)] for x, half in ((x0, half_root), (x1, half_tip))]


def polygon_loop(centre, radius, count, first_degrees=90.0):
    """(radius, z) points of a regular polygon around `centre` = (r, z), the first vertex at `first_degrees`."""
    r0, z0 = centre
    angles = [math.radians(first_degrees + k * 360.0 / count) for k in range(count)]
    return [(r0 + radius * math.cos(a), z0 + radius * math.sin(a)) for a in angles]


def turned_about_z(origin, degrees):
    return Matrix.Translation(Vector(origin)) @ Matrix.Rotation(math.radians(degrees), 4, "Z")

