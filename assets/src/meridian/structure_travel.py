"""Swept-box collision test for a part that animates as a node (plain Python with numpy, no Blender).

The box of a mover (or of one connected piece of it) runs from its pose for a signed travel along one of its own axes.
Surface points of every other part inside the box, minus the points inside the allowed volumes (the designed overlaps: a
reveal the mover slides through, a threshold it sinks into, the beams it wraps), are collisions.
"""

import numpy as np

CLEAR = 0.002
SPACING = 0.01


def surface_points(triangles):
    """Points on every triangle, at most SPACING apart along the longest edge."""
    out = [triangles.reshape(-1, 3)]
    for a, b, c in triangles:
        steps = int(np.ceil(max(np.linalg.norm(b - a), np.linalg.norm(c - a), np.linalg.norm(c - b)) / SPACING))
        for i in range(1, steps):
            for j in range(1, steps - i):
                out.append((a + (b - a) * i / steps + (c - a) * j / steps)[None, :])
    return np.vstack(out)


def to_local(matrix, points):
    return (np.c_[points, np.ones(len(points))] @ np.linalg.inv(matrix).T)[:, :3]


def to_world(matrix, points):
    return (np.c_[points, np.ones(len(points))] @ matrix.T)[:, :3]


def swept_box(local, axis, travel):
    low, high = local.min(axis=0), local.max(axis=0)
    if travel >= 0:
        high[axis] += travel
    else:
        low[axis] += travel
    return low + CLEAR, high - CLEAR


def inside(points, low, high):
    return np.all((points > low) & (points < high), axis=1)


def inside_any(points, volumes):
    hit = np.zeros(len(points), dtype=bool)
    for low, high in volumes:
        hit |= inside(points, low, high)
    return hit


def collisions(model, name, box, axis, travel, allowed=()):
    """Surface points of every other part inside the swept box of the part-local vertices `box`, by part name.

    `allowed` is a list of world (low, high) volumes where overlap is by design."""
    matrix = model.source_matrix(name)
    low, high = swept_box(box, axis, travel)
    hit = {}
    for part, tris in model.triangles_by_part().items():
        if part == name:
            continue
        local = to_local(matrix, tris.reshape(-1, 3)).reshape(-1, 3, 3)
        near = [t for t in local if np.all(t.max(axis=0) > low) and np.all(t.min(axis=0) < high)]
        if not near:
            continue
        points = surface_points(np.array(near))
        points = points[inside(points, low, high)]
        count = int((~inside_any(to_world(matrix, points), allowed)).sum()) if len(points) else 0
        if count:
            hit[part] = count
    return hit
