"""Open-edge check on a triangle soup (pure numpy): a boundary edge above the ground must lie inside the standing mass.

A lump (shoulder, foot stone) is cut open where it is buried in the mass. The cut is only hidden when it lies inside the
mass; an open edge outside the mass is a hole in the surface. Points are source axes (x, y, z up).
"""

import numpy as np

WELD = 1e-4
GROUND = 0.01
NEAR = 0.01


def weld_ids(points):
    keys = np.round(points / WELD).astype(np.int64)
    _, ids = np.unique(keys, axis=0, return_inverse=True)
    return ids.reshape(-1)


def boundary_points(triangles):
    """Positions of the vertices on an edge that only one triangle uses."""
    ids = weld_ids(triangles.reshape(-1, 3)).reshape(-1, 3)
    pairs = np.sort(np.concatenate([ids[:, [0, 1]], ids[:, [1, 2]], ids[:, [2, 0]]]), axis=1)
    unique, counts = np.unique(pairs, axis=0, return_counts=True)
    open_ids = np.unique(unique[counts == 1])
    flat = triangles.reshape(-1, 3)
    first = np.zeros(ids.max() + 1, np.int64)
    first[ids.reshape(-1)] = np.arange(len(flat))
    return flat[first[open_ids]]


def distance_to_triangles(points, triangles):
    """Smallest distance of each point (n, 3) to the triangles (m, 3, 3), measured to dense barycentric samples."""
    a, b, c = triangles[:, 0], triangles[:, 1], triangles[:, 2]
    steps = np.linspace(0.0, 1.0, 13)
    weights = [(u, v, 1.0 - u - v) for u in steps for v in steps if u + v <= 1.0 + 1e-9]
    samples = np.concatenate([u * a + v * b + w * c for u, v, w in weights])
    nearest = np.full(len(points), np.inf)
    for start in range(0, len(points), 64):
        chunk = points[start : start + 64]
        nearest[start : start + 64] = np.sqrt(((chunk[:, None, :] - samples[None]) ** 2).sum(axis=2)).min(axis=1)
    return nearest


def ray_crossings(points, triangles):
    """How many triangles a ray straight up from each point crosses."""
    a, b, c = triangles[:, 0, :2], triangles[:, 1, :2], triangles[:, 2, :2]
    counts = np.zeros(len(points), int)
    for index, point in enumerate(points):
        d1 = (b[:, 0] - a[:, 0]) * (point[1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (point[0] - a[:, 0])
        d2 = (c[:, 0] - b[:, 0]) * (point[1] - b[:, 1]) - (c[:, 1] - b[:, 1]) * (point[0] - b[:, 0])
        d3 = (a[:, 0] - c[:, 0]) * (point[1] - c[:, 1]) - (a[:, 1] - c[:, 1]) * (point[0] - c[:, 0])
        covered = ((d1 >= 0) & (d2 >= 0) & (d3 >= 0)) | ((d1 <= 0) & (d2 <= 0) & (d3 <= 0))
        normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
        usable = covered & (np.abs(normals[:, 2]) > 1e-9)
        height = triangles[:, 0, 2] - (normals[:, 0] * (point[0] - triangles[:, 0, 0]) + normals[:, 1] * (point[1] - triangles[:, 0, 1])) / np.where(usable, normals[:, 2], 1.0)
        counts[index] = int((usable & (height > point[2] + 1e-6)).sum())
    return counts


def open_edge_problems(triangles, mass):
    """One message per boundary vertex above the ground that is neither inside `mass` nor within NEAR of its surface."""
    points = boundary_points(triangles)
    points = points[points[:, 2] > GROUND]
    if not len(points):
        return []
    outside = ray_crossings(points, mass) % 2 == 0
    far = distance_to_triangles(points, mass) > NEAR if len(mass) else np.ones(len(points), bool)
    return [f"open edge at {np.round(p, 3).tolist()} outside the mass" for p in points[outside & far]]
