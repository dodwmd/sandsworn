"""Solid crossings between the parts of a structure in one pose (Blender, exact triangle tests).

Two parts cross when an edge of a face of one pierces a face of the other strictly inside both: the solids overlap. Parts that
only touch (a mass standing on the plinth, a roof on its body, a flush face) never pierce each other, so touching is not reported.
Candidates come from the BVH overlap of the two parts (bounding boxes of single faces); each face is a fan of triangles.
"""

import structure_clearance as clearance

EPS = 1e-6
MARGIN = 1e-5


def fan(face):
    verts = [vert.co for vert in face.verts]
    return [(verts[0], verts[k], verts[k + 1]) for k in range(1, len(verts) - 1)]


def pierces(p, q, triangle):
    """True when the segment p-q crosses the triangle strictly inside it and strictly between its endpoints."""
    a, b, c = triangle
    normal = (b - a).cross(c - a)
    length = normal.length
    if length < EPS:
        return False
    dp, dq = (p - a).dot(normal) / length, (q - a).dot(normal) / length
    if dp * dq >= 0 or min(abs(dp), abs(dq)) < MARGIN:
        return False
    point = p + (q - p) * (dp / (dp - dq))
    weights = barycentric(point, a, b, c, normal)
    return all(w > MARGIN for w in weights)


def barycentric(point, a, b, c, normal):
    area = normal.dot(normal)
    wa = (c - b).cross(point - b).dot(normal) / area
    wb = (a - c).cross(point - c).dot(normal) / area
    return wa, wb, 1.0 - wa - wb


def edges(triangle):
    a, b, c = triangle
    return ((a, b), (b, c), (c, a))


def triangles_cross(first, second):
    return any(pierces(p, q, second) for p, q in edges(first)) or any(pierces(p, q, first) for p, q in edges(second))


def faces_cross(face_a, face_b):
    return any(triangles_cross(x, y) for x in fan(face_a) for y in fan(face_b))


def parts_cross(trees, parts, a, b):
    """True when any candidate face pair of parts a and b really crosses."""
    by_name = {part.name: part for part in parts}
    for i, j in trees[a].overlap(trees[b]):
        if faces_cross(by_name[a].bm.faces[i], by_name[b].bm.faces[j]):
            return True
    return False


def crossing_pairs(parts, designed=frozenset()):
    """Pairs of part names whose solids cross, except the designed pairs (frozensets of two names)."""
    trees = clearance.part_trees(parts)
    names = list(trees)
    pairs = [(a, b) for i, a in enumerate(names) for b in names[i + 1:] if frozenset((a, b)) not in designed]
    return [(a, b) for a, b in pairs if parts_cross(trees, parts, a, b)]
