"""Fracture chunks of the destruction state: angular convex blocks cut out of the standing boulder.

Each `Cell` is a region of the boulder (an angle range, a height range and how deep the block reaches toward the axis).
Its outer points sit on `boulder_shape.surface`, so the chunk keeps the weathered rock face of the boulder; its inner
points and its top and bottom points are moved onto tilted planes, and the convex hull of all points is the chunk. A
hull face whose corners are all outer points is weathered rock; every other face is a fresh break face.
"""

import math
from dataclasses import dataclass

import bmesh
from mathutils import Vector

import boulder_stack as stack
from boulder_shape import CAP_TOP_Z, dome_point, lerp, surface
from harvester_geo import hsh

ANGLE_STEPS = 4
HIGH_CUTS = 3
WALL_JITTER = 0.05


@dataclass(frozen=True)
class Cell:
    arc: tuple
    levels: tuple
    inset: float
    seed: float
    tilt: tuple = (0.05, 0.0, -0.04, 0.03)
    dome: bool = False


def angles(cell):
    return [math.radians(lerp(cell.arc[0], cell.arc[1], i / ANGLE_STEPS)) for i in range(ANGLE_STEPS + 1)]


def plane(cell, offset):
    """Height change of the top (offset 0) or bottom (offset 2) fracture plane at a point: a tilted plane."""
    tx, ty = cell.tilt[offset], cell.tilt[offset + 1]
    return lambda point: tx * point.x + ty * point.y


def outer_rows(cell, theta):
    """Outer points of one angle, bottom to top, as (point, is_top, is_bottom)."""
    bottom, top = cell.levels
    heights = [bottom, lerp(bottom, top, 0.5)]
    rows = [(surface(theta, z), False, z == bottom) for z in heights]
    if cell.dome:
        rows += [(surface(theta, CAP_TOP_Z), False, False)]
        rows += [(dome_point(theta, 0.5), False, False)]
    else:
        rows += [(surface(theta, top), True, False)]
    return rows


def tilted(cell, point, is_top, is_bottom):
    point = point.copy()
    if is_top:
        point.z += plane(cell, 0)(point)
    if is_bottom and point.z > 1e-6:
        point.z += plane(cell, 2)(point)
    return point


def inner_points(cell):
    """(point, is_outer): the inner corners of the block; on a dome cell the inner top point stays on the rock dome."""
    bottom, top = cell.levels
    found = []
    for index, theta in enumerate(angles(cell)[:: ANGLE_STEPS // 2]):
        reach = cell.inset * (1.0 + WALL_JITTER * (hsh(index, 1.0, cell.seed) - 0.5) * 2)
        edge = surface(theta, bottom)
        base = Vector((edge.x * reach, edge.y * reach, edge.z))
        found.append((tilted(cell, base, False, True), False))
        if cell.dome:
            found.append((dome_point(theta, 1.0 - reach), True))
        else:
            edge = surface(theta, top)
            found.append((tilted(cell, Vector((edge.x * reach, edge.y * reach, edge.z)), True, False), False))
    return found


def cell_points(cell):
    """(point, is_outer) for every candidate hull vertex of the cell."""
    points = []
    for theta in angles(cell):
        points += [(tilted(cell, p, top, low), True) for p, top, low in outer_rows(cell, theta)]
    return points + inner_points(cell)


def hull_faces(points):
    scratch = bmesh.new()
    verts = [scratch.verts.new(p) for p, _ in points]
    result = bmesh.ops.convex_hull(scratch, input=verts)
    faces = [[verts.index(v) for v in f.verts] for f in result["geom"] if isinstance(f, bmesh.types.BMFace)]
    scratch.free()
    return faces


def add_chunk(part, cell, hp):
    points = cell_points(cell)
    faces = hull_faces(points)
    used = sorted({i for face in faces for i in face})
    made = {i: part.bm.verts.new(points[i][0]) for i in used}
    created = []
    for face in faces:
        outer = all(points[i][1] for i in face)
        created.append(part.face([made[i] for i in face], stack.ROCK if outer else stack.FRESH))
    bmesh.ops.recalc_face_normals(part.bm, faces=created)
    if hp:
        bmesh.ops.subdivide_edges(part.bm, edges=list(part.bm.edges), cuts=HIGH_CUTS, use_grid_fill=True)
