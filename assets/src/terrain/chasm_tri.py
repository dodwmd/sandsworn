"""Ear clipping triangulation of planar polygons (optionally with holes) given as lists of vertex tuples (x, y, ...).

The result is a list of triangles, counter-clockwise in the xy plane. Vertex tuples keep every extra attribute.
"""

EPSILON = 1e-12


def signed_area(polygon):
    total = 0.0
    for index, (x0, y0, *_) in enumerate(polygon):
        x1, y1 = polygon[(index + 1) % len(polygon)][:2]
        total += x0 * y1 - x1 * y0
    return total / 2.0


def cross(o, a, b):
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])


def inside_triangle(point, a, b, c):
    return cross(a, b, point) >= -EPSILON and cross(b, c, point) >= -EPSILON and cross(c, a, point) >= -EPSILON


def is_ear(polygon, index):
    count = len(polygon)
    a, b, c = polygon[index - 1], polygon[index], polygon[(index + 1) % count]
    if cross(a, b, c) <= EPSILON:
        return False
    corners = (a[:2], b[:2], c[:2])
    for other in polygon:
        if other[:2] not in corners and inside_triangle(other, a, b, c):
            return False
    return True


def ear_clip(polygon):
    remaining = list(polygon if signed_area(polygon) > 0 else reversed(polygon))
    triangles = []
    while len(remaining) > 3:
        index = next((i for i in range(len(remaining)) if is_ear(remaining, i)), None)
        if index is not None:
            triangles.append((remaining[index - 1], remaining[index], remaining[(index + 1) % len(remaining)]))
        else:
            index = next((i for i in range(len(remaining)) if abs(cross(remaining[i - 1], remaining[i], remaining[(i + 1) % len(remaining)])) <= EPSILON), None)
            if index is None:
                raise ValueError("polygon is not simple: no ear found")
        del remaining[index]
    if cross(*remaining) > EPSILON:
        triangles.append(tuple(remaining))
    return triangles


def segments_cross(p, q, r, s):
    d1, d2, d3, d4 = cross(p, q, r), cross(p, q, s), cross(r, s, p), cross(r, s, q)
    return d1 * d2 < -EPSILON and d3 * d4 < -EPSILON


def bridge_hole(outer, hole):
    """Merge a hole into the outer ring through the shortest corner-to-vertex segment that crosses no edge."""
    ring = list(outer if signed_area(outer) > 0 else reversed(outer))
    inner = list(hole if signed_area(hole) < 0 else reversed(hole))
    edges = [(ring[i], ring[(i + 1) % len(ring)]) for i in range(len(ring))]
    edges += [(inner[i], inner[(i + 1) % len(inner)]) for i in range(len(inner))]
    pairs = sorted(
        ((ring[i][0] - inner[j][0]) ** 2 + (ring[i][1] - inner[j][1]) ** 2, i, j) for i in range(len(ring)) for j in range(len(inner))
    )
    for _, i, j in pairs:
        if not any(segments_cross(ring[i], inner[j], a, b) for a, b in edges):
            return ring[: i + 1] + inner[j:] + inner[: j + 1] + ring[i:]
    raise ValueError("no bridge between hole and outer ring")


def triangulate(outer, holes=()):
    ring = outer
    for hole in holes:
        ring = bridge_hole(ring, hole)
    return ear_clip(ring)
