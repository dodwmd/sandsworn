"""Exact edge-triangle crossings between a moving set of triangles and a fixed set (plain Python with numpy, no Blender).

A sweep puts the mover at a series of poses; at each one every edge of a mover triangle is tested against every fixed triangle and
every edge of a fixed triangle against every mover triangle (Moeller-Trumbore on the segment). A crossing is a segment that meets
the triangle strictly inside its length and strictly inside its area: an end that only touches the triangle plane (a part standing on
its seat), a segment parallel to the plane (a face lying on its seat) and a segment that meets only an edge of the triangle are
contact, not a crossing. A real interpenetration also crosses the faces of the other mover, so the edge case is caught from there.
Candidate pairs come from bounding boxes first, so a pose costs the pairs that are near. Triangles are (n, 3, 3) arrays in source axes (x, y, z up).
"""

import numpy as np

TOUCH = 1e-4
PARALLEL = 1e-12
INTERIOR = 1e-6


def turned(triangles, pivot, degrees):
    """The triangles turned about the vertical line through `pivot`."""
    angle = np.radians(degrees)
    rotation = np.array([[np.cos(angle), -np.sin(angle), 0.0], [np.sin(angle), np.cos(angle), 0.0], [0.0, 0.0, 1.0]])
    return (triangles - pivot) @ rotation.T + pivot


def edges_of(triangles):
    """Start and end points of the three edges of every triangle, (3n, 3) each, and the triangle index of each edge."""
    starts = np.concatenate([triangles[:, 0], triangles[:, 1], triangles[:, 2]])
    ends = np.concatenate([triangles[:, 1], triangles[:, 2], triangles[:, 0]])
    return starts, ends, np.tile(np.arange(len(triangles)), 3)


def near_pairs(first, second):
    """Index pairs (i, j) of triangles whose bounding boxes meet."""
    low_a, high_a = first.min(axis=1), first.max(axis=1)
    low_b, high_b = second.min(axis=1), second.max(axis=1)
    meets = np.all((high_a[:, None, :] >= low_b[None, :, :] - TOUCH) & (low_a[:, None, :] <= high_b[None, :, :] + TOUCH), axis=2)
    return np.nonzero(meets)


def segments_cross(starts, ends, triangles):
    """Boolean per (segment, triangle) row: the segment crosses the triangle strictly inside its length."""
    a, edge1, edge2 = triangles[:, 0], triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0]
    direction = ends - starts
    length = np.linalg.norm(direction, axis=1)
    h = np.cross(direction, edge2)
    det = (edge1 * h).sum(axis=1)
    usable = np.abs(det) > PARALLEL
    safe = np.where(usable, det, 1.0)
    offset = starts - a
    u = (offset * h).sum(axis=1) / safe
    q = np.cross(offset, edge1)
    v = (direction * q).sum(axis=1) / safe
    t = (edge2 * q).sum(axis=1) / safe
    inside = (u > INTERIOR) & (v > INTERIOR) & (u + v < 1 - INTERIOR)
    strictly = (t * length > TOUCH) & ((1 - t) * length > TOUCH)
    return usable & inside & strictly


def crossings(mover, fixed):
    """Number of edge-triangle crossings between the two sets, counted in both directions."""
    first, second = near_pairs(mover, fixed)
    if not len(first):
        return 0
    total = 0
    for moving, still in ((mover[first], fixed[second]), (fixed[second], mover[first])):
        for k in range(3):
            total += int(segments_cross(moving[:, k], moving[:, (k + 1) % 3], still).sum())
    return total
