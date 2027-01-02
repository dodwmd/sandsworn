"""Seating check on one refinery GLB (plain Python with numpy, no Blender).

Every present part has a declared support in refinery_states (`SUPPORTS`): the ground, the plinth, or the body under it. The
lowest ring of the part must lie on the support's top surface, at every vertex of the ring: the height of the support at that
point is read from its upward triangles and from its vertices (a top face that is dropped under a settled roof leaves the ring of
top vertices). A part that floats, sinks or stands on air in any state fails. Side mounts must touch the face of their mass, and
the conveyor gallery, which has no base, must sink into the silo and the tower at its ends and hold both trestle posts in its body.
"""

import numpy as np

import refinery_states as layout

TOLERANCE = 0.002
BOTTOM_BAND = 0.003
UP = 0.3
EDGE_EPS = 1e-6
WELD = 1e-3


def bottom_ring(points):
    low = points[:, 2].min()
    return low, points[points[:, 2] <= low + BOTTOM_BAND]


def covering(triangles, x, y):
    """Heights at (x, y) of every upward triangle of the soup that covers the point (projected on the ground plane)."""
    a, b, c = triangles[:, 0], triangles[:, 1], triangles[:, 2]
    normals = np.cross(b - a, c - a)
    area = normals[:, 2]
    facing = normals[:, 2] > UP * np.linalg.norm(normals, axis=1)
    px, py = x - a[:, 0], y - a[:, 1]
    wb = (px * (c[:, 1] - a[:, 1]) - py * (c[:, 0] - a[:, 0])) / np.where(facing, area, 1.0)
    wc = ((b[:, 0] - a[:, 0]) * py - (b[:, 1] - a[:, 1]) * px) / np.where(facing, area, 1.0)
    inside = facing & (wb >= -EDGE_EPS) & (wc >= -EDGE_EPS) & (wb + wc <= 1 + EDGE_EPS)
    return (a[:, 2] + wb * (b[:, 2] - a[:, 2]) + wc * (c[:, 2] - a[:, 2]))[inside]


def ring_heights(support, x, y):
    """Every height at which the support has a surface or a vertex under (x, y)."""
    points = support["points"]
    near = (np.abs(points[:, 0] - x) < WELD) & (np.abs(points[:, 1] - y) < WELD)
    return np.concatenate([covering(support["triangles"], x, y), points[near, 2]])


def seat_problems(name, ground, support):
    """Problems of one part against its support: `support` is a height (float) or a dict of triangles and points."""
    low, ring = bottom_ring(ground)
    if not isinstance(support, dict):
        return [] if abs(low - support) <= TOLERANCE else [f"{name} rests at z {low:.3f} on the ground at {support:.3f}"]
    problems = []
    for x, y, z in ring:
        heights = ring_heights(support, x, y)
        if not len(heights) or np.abs(heights - z).min() > TOLERANCE:
            found = "nothing" if not len(heights) else f"z {heights[np.abs(heights - z).argmin()]:.3f}"
            problems.append(f"{name} stands at z {z:.3f} over {found} of its support at ({x:.2f}, {y:.2f})")
            break
    return problems


def soup(points, triangles):
    return {"points": points, "triangles": triangles}


def inside_solid(triangles, point):
    """True when a ray straight up from `point` crosses the soup an odd number of times (the soup is a closed solid there)."""
    a, b, c = triangles[:, 0], triangles[:, 1], triangles[:, 2]
    area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    ok = np.abs(area) > 1e-12
    safe = np.where(ok, area, 1.0)
    px, py = point[0] - a[:, 0], point[1] - a[:, 1]
    wb = (px * (c[:, 1] - a[:, 1]) - py * (c[:, 0] - a[:, 0])) / safe
    wc = ((b[:, 0] - a[:, 0]) * py - (b[:, 1] - a[:, 1]) * px) / safe
    covers = ok & (wb > 0) & (wc > 0) & (wb + wc < 1)
    heights = a[:, 2] + wb * (b[:, 2] - a[:, 2]) + wc * (c[:, 2] - a[:, 2])
    return int((covers & (heights > point[2])).sum()) % 2 == 1


def union(by_part, names):
    return np.concatenate([by_part[name] for name in names if name in by_part])


def end_problems(by_part, points):
    problems = []
    for label, end, carriers in (("west", points[:, 0].min(), ("silo", "silo_cap")), ("east", points[:, 0].max(), ("tower", "tower_roof"))):
        tip = points[np.abs(points[:, 0] - end) < WELD].mean(axis=0)
        if not inside_solid(union(by_part, carriers), tip):
            problems.append(f"the gallery's {label} end at x {end:.3f} is not inside {carriers[0]}")
    return problems


def post_problems(by_part):
    if "gallery_posts" not in by_part:
        return ["the gallery has no posts"]
    posts = by_part["gallery_posts"].reshape(-1, 3)
    problems = []
    for x in layout.POST_SITES:
        column = posts[np.abs(posts[:, 0] - x) < layout.POST_HALF + WELD]
        top = column[column[:, 2] == column[:, 2].max()].mean(axis=0)
        if not inside_solid(by_part["gallery"], top - np.array([0.0, 0.0, 0.005])):
            problems.append(f"the post at x {x} does not reach into the gallery")
    return problems


def carried_problems(by_part):
    """The gallery sinks into the silo and the tower, and both posts end inside its body."""
    if "gallery" not in by_part:
        return []
    return end_problems(by_part, by_part["gallery"].reshape(-1, 3)) + post_problems(by_part)


def side_problems(by_part):
    problems = []
    for name, host in layout.SIDE_MOUNTED.items():
        if name in by_part and host in by_part:
            gap = by_part[name].reshape(-1, 3)[:, 0].min() - by_part[host].reshape(-1, 3)[:, 0].max()
            if abs(gap) > TOLERANCE:
                problems.append(f"{name} is {gap:.3f} off the face of {host}")
    return problems


def seating_problems(by_part):
    """Problems of every present part against its declared support, in the world pose of one GLB (triangles by part)."""
    problems = [f"{name} has no declared support" for name in layout.unsupported_parts(by_part)]
    for name, support_name in layout.SUPPORTS.items():
        if name not in by_part:
            continue
        ground = by_part[name].reshape(-1, 3)
        if support_name == "@":
            problems += seat_problems(name, ground, layout.GROUND[name])
        elif support_name in by_part:
            triangles = by_part[support_name]
            problems += seat_problems(name, ground, soup(triangles.reshape(-1, 3), triangles))
        else:
            problems.append(f"{name} stands on {support_name}, which is not there")
    return problems + side_problems(by_part) + carried_problems(by_part)


def model_problems(model):
    return seating_problems(model.triangles_by_part())
