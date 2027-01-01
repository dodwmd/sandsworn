"""Triangle-soup queries for the Tessarine checks (numpy only): closest distance and crossing triangle pairs.

Triangles are arrays of shape (n, 3, 3). A crossing is a proper intersection (an edge of one triangle passes through the
interior of the other); touching, shared edges and gaps are not crossings.
"""

import numpy as np

EDGE_STEP = 0.02
EPS = 1e-9
CHUNK = 4000


def bounds_overlap(a, b, margin):
    """(len(a), len(b)) bool: bounding boxes of the triangles overlap within `margin`."""
    a_lo, a_hi = a.min(axis=1)[:, None, :] - margin, a.max(axis=1)[:, None, :] + margin
    b_lo, b_hi = b.min(axis=1)[None, :, :], b.max(axis=1)[None, :, :]
    return ((a_lo <= b_hi) & (a_hi >= b_lo)).all(axis=2)


def sample_points(triangles):
    """Corners plus a point every EDGE_STEP along every edge, so an edge-to-edge contact is not missed."""
    points = [triangles.reshape(-1, 3)]
    for i in range(3):
        start, end = triangles[:, i], triangles[:, (i + 1) % 3]
        counts = np.maximum(np.ceil(np.linalg.norm(end - start, axis=1) / EDGE_STEP).astype(int), 1)
        owner = np.repeat(np.arange(len(counts)), counts)
        step = np.arange(counts.sum()) - np.repeat(np.cumsum(counts) - counts, counts)
        fraction = (step + 1) / counts[owner]
        points.append(start[owner] + (end[owner] - start[owner]) * fraction[:, None])
    return np.concatenate(points)


def segment_distance(p, a, b):
    ab = b - a
    t = np.clip(((p - a) * ab).sum(-1) / np.maximum((ab * ab).sum(-1), EPS), 0.0, 1.0)
    return np.linalg.norm(p - (a + ab * t[..., None]), axis=-1)


def point_triangle_distance(p, tri):
    """p (P, 1, 3) against tri (1, T, 3, 3): distance to the closed triangles, (P, T)."""
    a, b, c = tri[..., 0, :], tri[..., 1, :], tri[..., 2, :]
    normal = np.cross(b - a, c - a)
    length = np.maximum(np.linalg.norm(normal, axis=-1), EPS)
    unit = normal / length[..., None]
    height = ((p - a) * unit).sum(-1)
    foot = p - unit * height[..., None]
    inside = np.ones(height.shape, bool)
    for u, v in ((a, b), (b, c), (c, a)):
        inside &= (np.cross(v - u, foot - u) * unit).sum(-1) >= -EPS
    edges = np.minimum(np.minimum(segment_distance(p, a, b), segment_distance(p, b, c)), segment_distance(p, c, a))
    return np.where(inside, np.abs(height), edges)


def one_way_distance(a, b, limit):
    """Smallest distance from samples of `a` (corners and edge points) to the triangles of `b`."""
    candidates = bounds_overlap(a, b, limit).any(axis=0)
    if not candidates.any():
        return np.inf
    points, target = sample_points(a), b[candidates]
    best = np.inf
    for start in range(0, len(points), CHUNK):
        chunk = points[start : start + CHUNK, None, :]
        best = min(best, float(point_triangle_distance(chunk, target[None]).min()))
    return best


def min_distance(a, b, limit):
    """Smallest distance between two triangle soups, sampled from both sides."""
    return min(one_way_distance(a, b, limit), one_way_distance(b, a, limit))


def segments_pierce(start, end, tri):
    """Segments (n, 3) against triangles (n, 3, 3): the segment passes through the triangle interior."""
    a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]
    e1, e2, direction = b - a, c - a, end - start
    h = np.cross(direction, e2)
    det = (e1 * h).sum(-1)
    safe = np.where(np.abs(det) < EPS, 1.0, det)
    offset = start - a
    u = (offset * h).sum(-1) / safe
    q = np.cross(offset, e1)
    v = (direction * q).sum(-1) / safe
    t = (e2 * q).sum(-1) / safe
    return (np.abs(det) >= EPS) & (u > EPS) & (v > EPS) & (u + v < 1 - EPS) & (t > EPS) & (t < 1 - EPS)


def crossing_pairs(a, b):
    """Number of triangle pairs (one from each soup) that cross."""
    first, second = np.nonzero(bounds_overlap(a, b, 0.0))
    if not len(first):
        return 0
    ta, tb = a[first], b[second]
    crossed = np.zeros(len(first), bool)
    for i in range(3):
        j = (i + 1) % 3
        crossed |= segments_pierce(ta[:, i], ta[:, j], tb) | segments_pierce(tb[:, i], tb[:, j], ta)
    return int(crossed.sum())


WELD = 1e-5


def welded_pieces(triangles):
    """The triangle soup split into pieces that share vertices (welded at WELD), as a list of (n, 3, 3) arrays."""
    keys = np.round(triangles.reshape(-1, 3) / WELD).astype(np.int64)
    _, vertex = np.unique(keys, axis=0, return_inverse=True)
    corners = vertex.reshape(-1, 3)
    parent = np.arange(corners.max() + 1)

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for a, b, c in corners:
        parent[find(b)] = find(a)
        parent[find(c)] = find(a)
    roots = np.array([find(a) for a in corners[:, 0]])
    return [triangles[roots == root] for root in np.unique(roots)]
