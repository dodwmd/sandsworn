"""Exact-enough distances between triangle soups (numpy only): edge-triangle crossings and point-triangle distances.

`crossings(a, b)` counts the edges of soup `a` that cut a triangle of `b`. `gap(a, b)` is 0 when either soup cuts the other,
otherwise the smallest distance from the corners and from sample points along the edges of one soup to the surface of the other
(the true minimum is a corner-face or an edge-edge pair; the edge samples cover the second case to 1/6 of an edge).
Triangles are (n, 3, 3) arrays in source axes.
"""

import numpy as np

EPS = 1e-9
EDGE_SAMPLES = 6


def edges_of(triangles):
    """(3n, 2, 3) edge segments."""
    return np.concatenate([triangles[:, [0, 1]], triangles[:, [1, 2]], triangles[:, [2, 0]]])


def crossings(a, b):
    """Number of edges of `a` that pass through a triangle of `b` (Moller-Trumbore on every pair)."""
    if not len(a) or not len(b):
        return 0
    segments = edges_of(a)
    start, direction = segments[:, 0][:, None, :], (segments[:, 1] - segments[:, 0])[:, None, :]
    origin = b[:, 0][None]
    edge1, edge2 = (b[:, 1] - b[:, 0])[None], (b[:, 2] - b[:, 0])[None]
    pvec = np.cross(direction, edge2)
    det = (edge1 * pvec).sum(axis=2)
    safe = np.where(np.abs(det) < EPS, np.nan, det)
    tvec = start - origin
    u = (tvec * pvec).sum(axis=2) / safe
    qvec = np.cross(tvec, edge1)
    v = (direction * qvec).sum(axis=2) / safe
    t = (edge2 * qvec).sum(axis=2) / safe
    hit = (u >= 0) & (v >= 0) & (u + v <= 1) & (t >= 0) & (t <= 1)
    return int(hit.any(axis=1).sum())


def point_segment_distance(points, start, end):
    """Distance from points (m, 1, 3) to segments given by start and end (1, n, 3)."""
    axis = end - start
    length = np.maximum((axis * axis).sum(axis=2), EPS)
    t = np.clip(((points - start) * axis).sum(axis=2) / length, 0.0, 1.0)
    return np.linalg.norm(points - (start + t[..., None] * axis), axis=2)


def point_triangle_distance(points, triangles):
    """(m, n) distances from points to triangles."""
    p = points[:, None, :]
    a, b, c = triangles[None, :, 0], triangles[None, :, 1], triangles[None, :, 2]
    normal = np.cross(b - a, c - a)
    norm = np.maximum(np.linalg.norm(normal, axis=2), EPS)
    height = ((p - a) * normal).sum(axis=2) / norm
    foot = p - (height / norm)[..., None] * normal
    inside = np.ones(height.shape, bool)
    for first, second in ((a, b), (b, c), (c, a)):
        inside &= (np.cross(second - first, foot - first) * normal).sum(axis=2) >= 0
    edge = np.minimum(np.minimum(point_segment_distance(p, a, b), point_segment_distance(p, b, c)), point_segment_distance(p, c, a))
    return np.where(inside, np.abs(height), edge)


def sample_points(triangles):
    """Corners plus EDGE_SAMPLES interior points along every edge."""
    segments = edges_of(triangles)
    steps = np.arange(1, EDGE_SAMPLES + 1) / (EDGE_SAMPLES + 1)
    along = segments[:, 0][:, None, :] + steps[None, :, None] * (segments[:, 1] - segments[:, 0])[:, None, :]
    return np.concatenate([triangles.reshape(-1, 3), along.reshape(-1, 3)])


def surface_distance(a, b):
    """Smallest distance from the sample points of `a` to the triangles of `b`."""
    return float(point_triangle_distance(sample_points(a), b).min())


def gap(a, b):
    if crossings(a, b) or crossings(b, a):
        return 0.0
    return min(surface_distance(a, b), surface_distance(b, a))


def bounds_gap(a, b):
    """Lower bound of gap(a, b) from the two bounding boxes."""
    low_a, high_a = a.reshape(-1, 3).min(axis=0), a.reshape(-1, 3).max(axis=0)
    low_b, high_b = b.reshape(-1, 3).min(axis=0), b.reshape(-1, 3).max(axis=0)
    apart = np.maximum(0.0, np.maximum(low_a - high_b, low_b - high_a))
    return float(np.linalg.norm(apart))
