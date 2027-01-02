"""Exact triangle tests for the barracks checks (plain Python with numpy, no Blender).

`boxes_hit` is the separating-axis test of triangles against an axis-aligned box, so a thin wall that crosses the box between
two vertices is found; `near_surface` returns the points within a distance of any triangle's plane and inside the triangle.
Triangles are (n, 3, 3) arrays in source axes (x, y, z up).
"""

import numpy as np

EYE = np.eye(3)
BARY_EPS = 1e-6


def boxes_hit(triangles, low, high):
    """Boolean per triangle: the triangle and the box [low, high] share a point (touching counts)."""
    centre, half = (low + high) / 2, (high - low) / 2
    v = triangles - centre
    hit = np.all((v.max(axis=1) >= -half) & (v.min(axis=1) <= half), axis=1)
    edges = np.stack([v[:, 1] - v[:, 0], v[:, 2] - v[:, 1], v[:, 0] - v[:, 2]], axis=1)
    normal = np.cross(edges[:, 0], edges[:, 1])
    hit &= np.abs((normal * v[:, 0]).sum(axis=1)) <= (half * np.abs(normal)).sum(axis=1)
    for edge in range(3):
        for axis in EYE:
            cross = np.cross(edges[:, edge], axis)
            spans = np.einsum("nij,nj->ni", v, cross)
            radius = (half * np.abs(cross)).sum(axis=1)
            hit &= (spans.min(axis=1) <= radius) & (spans.max(axis=1) >= -radius)
    return hit


def near_surface(points, triangles, tolerance):
    """Boolean per point: within `tolerance` of the plane of some triangle and inside that triangle (edges included)."""
    found = np.zeros(len(points), dtype=bool)
    if not len(points) or not len(triangles):
        return found
    a, b, c = triangles[:, 0], triangles[:, 1], triangles[:, 2]
    normal = np.cross(b - a, c - a)
    length = np.linalg.norm(normal, axis=1)
    ok = length > 1e-12
    unit = normal[ok] / length[ok][:, None]
    a, b, c = a[ok], b[ok], c[ok]
    for index, point in enumerate(points):
        distance = np.abs(((point - a) * unit).sum(axis=1))
        for t in np.flatnonzero(distance <= tolerance):
            found[index] |= inside_triangle(point, a[t], b[t], c[t])
            if found[index]:
                break
    return found


def inside_triangle(point, a, b, c):
    v0, v1, v2 = b - a, c - a, point - a
    d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
    denominator = d00 * d11 - d01 * d01
    if abs(denominator) < 1e-18:
        return False
    s, t = (d11 * d20 - d01 * d21) / denominator, (d00 * d21 - d01 * d20) / denominator
    return s >= -BARY_EPS and t >= -BARY_EPS and s + t <= 1 + BARY_EPS


def unique_points(triangles):
    return np.unique(np.round(triangles.reshape(-1, 3), 5), axis=0)


def overlapping(triangles, low, high, margin=0.0):
    """The triangles whose own bounding box meets [low - margin, high + margin]."""
    tri_low, tri_high = triangles.min(axis=1), triangles.max(axis=1)
    return triangles[np.all((tri_high >= low - margin) & (tri_low <= high + margin), axis=1)]
