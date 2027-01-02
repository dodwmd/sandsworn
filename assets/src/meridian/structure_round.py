"""Round solids for structure parts: frustums that share their rings, and a cylinder lying on a bed.

`cyl` (harvester_geo.Part) returns the side faces first, then the start cap, then the end cap. A frustum that stands on another
one or on a roof drops the caps that would be hidden contact faces, so two frustums joined at the same ring radius make one
continuous skin. `flat_cylinder` turns the ring so that one side facet is horizontal at the bottom and deletes it; the bed
under it (`bed`) has no top face over that facet, so the support and the cylinder close each other with no hidden face.
"""

import math

import bmesh
from mathutils import Vector

from harvester_geo import V, box_pts

SEGMENTS = 16
FLAT = 1e-7
CAPS = "SE"


def frustum(part, start, end, radii, region, team=False, drop=(), rot=0.0, segs=SEGMENTS):
    """A frustum from radius radii[0] at `start` to radii[1] at `end`; `drop` is "S" (start cap) and/or "E" (end cap)."""
    faces = part.cyl(start, end, radii[0], radii[1], segs=segs, region=region, team=team, rot=rot)
    bmesh.ops.delete(part.bm, geom=[faces[segs + CAPS.index(key)] for key in drop], context="FACES_ONLY")
    return faces[:segs]


def tier(part, centre, z0, z1, radii, region, team=False, drop=(), segs=SEGMENTS):
    """An upright frustum from z0 to z1 over `centre`."""
    return frustum(part, (*centre, z0), (*centre, z1), radii, region, team, drop, segs=segs)


def horizontal_rotation(start, end, segs=SEGMENTS):
    """The ring rotation (0 or half a segment) that puts a side facet flat at the bottom of a cylinder from `start` to `end`."""
    basis = (Vector(end) - Vector(start)).normalized().to_track_quat("Z", "Y").to_matrix()
    for rot in (0.0, math.pi / segs):
        heights = [(basis @ V(math.cos(rot + t * 2 * math.pi / segs), math.sin(rot + t * 2 * math.pi / segs), 0)).z for t in range(segs)]
        if sum(abs(h - min(heights)) < FLAT for h in heights) == 2:
            return rot
    raise ValueError("no ring rotation gives a flat bottom facet")


def flat_cylinder(part, start, end, radii, region, team=False, drop=(), segs=SEGMENTS):
    """A horizontal frustum whose lowest facet is horizontal and deleted; returns nothing, the bed closes the hole."""
    sides = frustum(part, start, end, radii, region, team, drop, horizontal_rotation(start, end, segs), segs)
    lowest = min(sides, key=lambda face: face.calc_center_median().z)
    bmesh.ops.delete(part.bm, geom=[lowest], context="FACES_ONLY")


def lying_frustum(part, start, end, radii, region, team=False, drop=(), segs=SEGMENTS):
    """A horizontal frustum with a flat bottom facet kept (it rests on, or hangs clear of, its support)."""
    return frustum(part, start, end, radii, region, team, drop, horizontal_rotation(start, end, segs), segs)


def bed(part, x, y_span, half_width, z0, z1, facet_half, region):
    """A bar along Y under a flat_cylinder: top closed except over the facet (|x - x0| below facet_half), which the cylinder closes."""
    y0, y1 = y_span
    part.box(box_pts(x - half_width, x + half_width, y0, y1, z0, z1), region, drop=("B", "T"), ch=0.0)
    for a, b in ((x - half_width, x - facet_half), (x + facet_half, x + half_width)):
        if b - a > FLAT:
            part.face([V(a, y0, z1), V(b, y0, z1), V(b, y1, z1), V(a, y1, z1)], region)
