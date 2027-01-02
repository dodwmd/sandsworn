"""Seating and connectivity of the barracks parts in one GLB, at rest and with the doors open (plain Python with numpy).

`SUPPORTS` (barracks_states) names what every part stands on. A part is seated when at least three non-collinear points of it
lie on the surface of its supports (a vertex of one within 2 mm of a triangle of the other), so a roof that floats, a pier
that stops short of the canopy or a fin that hangs off its plinth fails in every state. The door leaves are guided instead:
they must stay inside the wall thickness, inside the wall ends and above the threshold sink. Connectivity then joins every pair
of parts that touch, plus each leaf to the walls, and every part must reach the footing through them.
"""

import itertools

import numpy as np

import barracks_states as layout
import barracks_tri as tri

TOUCH = 0.002
MIN_SPREAD = 1e-4
GUIDE_MARGIN = 0.005


def bounds(triangles):
    points = triangles.reshape(-1, 3)
    return points.min(axis=0), points.max(axis=0)


def meet(a, b):
    (alow, ahigh), (blow, bhigh) = bounds(a), bounds(b)
    return bool(np.all(ahigh >= blow - TOUCH) and np.all(bhigh >= alow - TOUCH))


def points_on(points, triangles):
    """The points (n, 3) lying on the surface of the triangles."""
    low, high = bounds(triangles)
    near = points[np.all((points >= low - TOUCH) & (points <= high + TOUCH), axis=1)]
    return near[tri.near_surface(near, triangles, TOUCH)]


def contact_points(a, b):
    """Points where two parts touch: vertices of either lying on the other's surface (empty when their boxes are apart)."""
    if not meet(a, b):
        return np.zeros((0, 3))
    found = [points_on(tri.unique_points(a), b), points_on(tri.unique_points(b), a)]
    return np.unique(np.round(np.vstack(found), 4), axis=0)


def spread(points):
    """Area spanned by the points: zero for fewer than three or for collinear points."""
    if len(points) < 3:
        return 0.0
    centred = points - points.mean(axis=0)
    singular = np.linalg.svd(centred, compute_uv=False)
    return float(singular[1])


def seat_problems(by_part):
    problems = []
    for name, supports in layout.SUPPORTS.items():
        if name not in by_part:
            continue
        points = [contact_points(by_part[name], by_part[support]) for support in supports if support in by_part]
        found = np.vstack(points) if points else np.zeros((0, 3))
        if spread(found) < MIN_SPREAD:
            problems.append(f"{name} is unseated: {len(found)} contact points with {', '.join(supports)}")
    return problems


def guide_problems(by_part):
    """A door leaf stays inside the wall thickness and the wall ends, above its threshold sink, in every pose."""
    problems = []
    y0, y1 = layout.HALL[2] + GUIDE_MARGIN, layout.HALL[2] + layout.WALL_THICKNESS - GUIDE_MARGIN
    for name in layout.DOOR_LEAVES:
        if name not in by_part:
            continue
        low, high = bounds(by_part[name])
        inside = low[1] >= y0 and high[1] <= y1 and low[0] >= layout.HALL[0] + GUIDE_MARGIN and high[0] <= layout.HALL[1] - GUIDE_MARGIN
        sunk = layout.FLOOR - layout.DOOR_SINK - GUIDE_MARGIN <= low[2] <= layout.FLOOR and high[2] <= layout.GATE_TOP + GUIDE_MARGIN
        if not inside or not sunk:
            problems.append(f"{name} leaves its guide: x {low[0]:.3f}..{high[0]:.3f}, y {low[1]:.3f}..{high[1]:.3f}, z {low[2]:.3f}..{high[2]:.3f}")
    return problems


def connectivity_problems(by_part):
    """Parts that do not reach the footing through touching parts (and the guided door leaves)."""
    names = list(by_part)
    links = {name: set() for name in names}
    for a, b in itertools.combinations(names, 2):
        if len(contact_points(by_part[a], by_part[b])):
            links[a].add(b)
            links[b].add(a)
    for leaf, holds in layout.GUIDED.items():
        for held in holds:
            if leaf in links and held in links:
                links[leaf].add(held)
                links[held].add(leaf)
    reached, frontier = {"footing"}, ["footing"]
    while frontier:
        for other in links[frontier.pop()] - reached:
            reached.add(other)
            frontier.append(other)
    return [f"{name} is not connected to the footing" for name in names if name not in reached]


def support_problems(by_part):
    return seat_problems(by_part) + guide_problems(by_part) + connectivity_problems(by_part)
