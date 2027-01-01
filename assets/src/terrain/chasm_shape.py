"""Build one chasm piece mesh from its wall chains (art bible 1b.4, 1b.5). Pure Python, no Blender.

Axes: x east, y north, z up, origin at the tile centre, ground at z 0. A chain is an open or closed polyline of (x, y, floor z)
walked with the opening on its left. Open chains start and end on the tile boundary. Faces are ground (z 0, outside the lip),
lip (a sloped strip rising to the wall top), wall (vertical, down to the floor) and floor. A vertex is
(x, y, z, u0, v0, u1, v1, kind, ao, ground): u0 v0 span the ground plane over 4 tiles, u1 v1 are the wall texture
coordinates (u once per tile along the run, v from the lip so strata line up across pieces), kind is 1 on wall and lip.
"""

import math
from typing import NamedTuple

HALF = 0.5
LIP_RISE = 0.03
LIP_WIDTH = 0.05
WALL_TOP_V = 0.90
LIP_BAND_V = (0.935, 0.985)
GROUND_REPEAT_TILES = 4.0
EDGE_TOLERANCE = 1e-9
CRACK_FLOOR_AO = 0.4
VALLEY_FLOOR_AO = 0.55
OPEN_FLOOR_AO = 0.85


class Chain(NamedTuple):
    points: list
    closed: bool = False


def authored_ground_uv(x, y):
    """The ground coordinate in the node's own frame: not stored in the GLB, because a rotated node would keep it."""
    return (x + HALF) / GROUND_REPEAT_TILES, (y + HALF) / GROUND_REPEAT_TILES


def vertex(x, y, z, kind, ao, ground=0.0, u1=0.0, v1=0.0):
    return (x, y, z, *authored_ground_uv(x, y), u1, v1, kind, ao, ground)


def on_boundary(point):
    return abs(abs(point[0]) - HALF) < EDGE_TOLERANCE or abs(abs(point[1]) - HALF) < EDGE_TOLERANCE


def perimeter(x, y):
    """Counter-clockwise position on the tile boundary in 0..4, starting at the south-east corner."""
    if abs(x - HALF) < EDGE_TOLERANCE:
        return (y + HALF) % 4.0
    if abs(y - HALF) < EDGE_TOLERANCE:
        return 1.0 + (HALF - x)
    if abs(x + HALF) < EDGE_TOLERANCE:
        return 2.0 + (HALF - y)
    return 3.0 + (x + HALF)


CORNERS = ((HALF, -HALF), (HALF, HALF), (-HALF, HALF), (-HALF, -HALF))


def boundary_walk(start, end, counter_clockwise):
    """Corner points strictly between two boundary positions, walking in one direction."""
    p_start, p_end = perimeter(*start[:2]), perimeter(*end[:2])
    span = (p_end - p_start) % 4.0 if counter_clockwise else (p_start - p_end) % 4.0
    corners = []
    for step in range(1, 5):
        mark = (math.floor(p_start) + step) % 4 if counter_clockwise else (math.ceil(p_start) - step) % 4
        travelled = (mark - p_start) % 4.0 if counter_clockwise else (p_start - mark) % 4.0
        if 0.0 < travelled < span - EDGE_TOLERANCE:
            corners.append(CORNERS[mark])
    return corners


def segment_normals(points, closed):
    count = len(points)
    last = count if closed else count - 1
    normals = []
    for index in range(last):
        x0, y0 = points[index][:2]
        x1, y1 = points[(index + 1) % count][:2]
        length = math.hypot(x1 - x0, y1 - y0)
        normals.append((-(y1 - y0) / length, (x1 - x0) / length))
    return normals


def edge_axis_offset(point, left):
    """Outward lip direction at a boundary point: along the tile edge, away from the opening."""
    if abs(abs(point[0]) - HALF) < EDGE_TOLERANCE:
        return (0.0, -math.copysign(1.0, left[1]))
    return (-math.copysign(1.0, left[0]), 0.0)


def outward_offsets(chain):
    points, normals = chain.points, segment_normals(chain.points, chain.closed)
    offsets = []
    for index in range(len(points)):
        if not chain.closed and index in (0, len(points) - 1):
            offsets.append(edge_axis_offset(points[index], normals[min(index, len(normals) - 1)]))
            continue
        before, after = normals[index - 1], normals[index % len(normals)]
        mean = (before[0] + after[0], before[1] + after[1])
        length = math.hypot(*mean)
        unit = (mean[0] / length, mean[1] / length)
        scale = 1.0 / max(0.5, unit[0] * after[0] + unit[1] * after[1])
        offsets.append((-unit[0] * scale, -unit[1] * scale))
    return offsets


def outer_points(chain):
    return [(p[0] + o[0] * LIP_WIDTH, p[1] + o[1] * LIP_WIDTH, 0.0) for p, o in zip(chain.points, outward_offsets(chain), strict=True)]


def run_coordinates(chain):
    """Wall texture u at every vertex (one more entry for a closed chain): arc length in tiles, mirrored about the middle of an open run."""
    points = chain.points + ([chain.points[0]] if chain.closed else [])
    along = [0.0]
    for a, b in zip(points, points[1:], strict=False):
        along.append(along[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    total = along[-1]
    if chain.closed:
        scale = max(1, round(total)) / total
        return [s * scale for s in along]
    return [min(s, total - s) for s in along]


def foot_ao(z):
    return CRACK_FLOOR_AO if z < -0.65 else VALLEY_FLOOR_AO
