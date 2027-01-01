"""The face a fallen chunk lies on (pure numpy, glTF axes, y up).

A chunk is a convex block, so any of its flat faces can carry it. The chosen face is the largest flat face that supports
the chunk's centre: the centre, projected along the face normal, lands inside the face. The chunk is turned so that face
looks straight down.
"""

import numpy as np

SAME_PLANE = 0.98
PLANE_TOLERANCE = 0.01
DOWN = np.array([0.0, -1.0, 0.0])
FALLBACK_AXIS = np.array([0.3, 1.0, 0.2])


def face_groups(triangles):
    """Coplanar triangle groups as lists of triangle indices, largest area first."""
    normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    areas = np.linalg.norm(normals, axis=1) / 2
    units = normals / np.maximum(areas, 1e-12)[:, None] / 2
    left, groups = list(np.argsort(-areas)), []
    while left:
        first = left[0]
        plane = float(units[first] @ triangles[first, 0])
        same = [i for i in left if units[i] @ units[first] > SAME_PLANE and abs(units[first] @ triangles[i, 0] - plane) < PLANE_TOLERANCE]
        groups.append((float(areas[same].sum()), same, units[first]))
        left = [i for i in left if i not in same]
    return sorted(groups, key=lambda g: -g[0])


def contains(triangle, point, normal):
    edges = [(triangle[(k + 1) % 3] - triangle[k], point - triangle[k]) for k in range(3)]
    sides = [float(np.cross(e, p) @ normal) for e, p in edges]
    return all(s >= -1e-9 for s in sides) or all(s <= 1e-9 for s in sides)


def supports(triangles, group, normal, centre):
    plane_point = triangles[group[0], 0]
    foot = centre - normal * float((centre - plane_point) @ normal)
    return any(contains(triangles[i], foot, normal) for i in group)


def resting_normal(triangles):
    """Outward unit normal of the face the chunk lies on."""
    centre = triangles.reshape(-1, 3).mean(axis=0)
    for _, group, normal in face_groups(triangles):
        if supports(triangles, group, normal, centre):
            return normal
    return face_groups(triangles)[0][2]


def turn_to_down(normal):
    """(unit axis, angle in 0..pi) of the shortest turn that takes `normal` to straight down."""
    axis = np.cross(normal, DOWN)
    length = float(np.linalg.norm(axis))
    angle = float(np.arctan2(length, normal @ DOWN))
    return (axis / length if length > 1e-6 else FALLBACK_AXIS / np.linalg.norm(FALLBACK_AXIS)), angle
