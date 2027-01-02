"""Seating and connectivity of the yard parts in one GLB, at rest and with the door leaves run out to their open pose (plain Python, numpy).

`SUPPORTS` (yard_states) names what every part stands on. A part is seated when at least three non-collinear points of it lie on
the surface of its supports (barracks_support.contact_points: a vertex of one within 2 mm of a triangle of the other), so a roof
that floats, a crane whose mast stops short of the roof or a bastion off the plinth fails in every state. The door leaves are
guided instead: they must stay inside the wall thickness, inside the wall ends and above the threshold sink. Connectivity then
joins every pair of parts that touch, plus each leaf to the walls, and every part must reach the footing through them.
"""

import itertools

import numpy as np

import barracks_support as contact
import yard_states as layout

GUIDE_MARGIN = 0.005
WELD_DECIMALS = 4
GROUND_TOLERANCE = 0.001


def seat_problems(by_part):
    problems = []
    for name, supports in layout.SUPPORTS.items():
        if name not in by_part:
            continue
        points = [contact.contact_points(by_part[name], by_part[support]) for support in supports if support in by_part]
        found = np.vstack(points) if points else np.zeros((0, 3))
        if contact.spread(found) < contact.MIN_SPREAD:
            problems.append(f"{name} is unseated: {len(found)} contact points with {', '.join(supports)}")
    return problems


def guide_problems(by_part):
    """A door leaf stays inside the wall thickness and the wall ends, above its threshold sink, in every pose."""
    problems = []
    y0, y1 = layout.KEEP[2] + GUIDE_MARGIN, layout.KEEP[2] + layout.WALL_THICKNESS - GUIDE_MARGIN
    for name in layout.DOOR_LEAVES:
        if name not in by_part:
            continue
        low, high = contact.bounds(by_part[name])
        inside = low[1] >= y0 and high[1] <= y1 and low[0] >= layout.KEEP[0] + GUIDE_MARGIN and high[0] <= layout.KEEP[1] - GUIDE_MARGIN
        sunk = layout.FLOOR - layout.DOOR_SINK - GUIDE_MARGIN <= low[2] <= layout.FLOOR and high[2] <= layout.GATE_TOP + GUIDE_MARGIN
        if not inside or not sunk:
            problems.append(f"{name} leaves its guide: x {low[0]:.3f}..{high[0]:.3f}, y {low[1]:.3f}..{high[1]:.3f}, z {low[2]:.3f}..{high[2]:.3f}")
    return problems


def welded_pieces(triangles):
    """The connected pieces of a part: triangles that share a corner position (rounded to 0.1 mm) belong to one piece."""
    parent = {}

    def find(key):
        while parent.setdefault(key, key) != key:
            parent[key] = parent[parent[key]]
            key = parent[key]
        return key

    keys = [[tuple(np.round(corner, WELD_DECIMALS)) for corner in triangle] for triangle in triangles]
    for corner_keys in keys:
        for other in corner_keys[1:]:
            parent[find(other)] = find(corner_keys[0])
    groups = {}
    for triangle, corner_keys in zip(triangles, keys):
        groups.setdefault(find(corner_keys[0]), []).append(triangle)
    return [np.array(group) for group in groups.values()]


def piece_map(by_part):
    """{name#index: triangles} for every welded piece of every part; a one-piece part keeps its plain name."""
    out = {}
    for name, triangles in by_part.items():
        found = welded_pieces(triangles)
        out.update({name if len(found) == 1 else f"{name}#{index}": piece for index, piece in enumerate(found)})
    return out


def owner(piece_name):
    return piece_name.split("#")[0]


def links_between(pieces):
    links = {name: set() for name in pieces}
    for a, b in itertools.combinations(pieces, 2):
        if len(contact.contact_points(pieces[a], pieces[b])):
            links[a].add(b)
            links[b].add(a)
    for leaf, holds in layout.GUIDED.items():
        for a, b in itertools.product(pieces, repeat=2):
            if owner(a) == leaf and owner(b) in holds:
                links[a].add(b)
                links[b].add(a)
    return links


def connectivity_problems(by_part):
    """Welded pieces that do not reach the ground (a piece with a point at z 0) through touching pieces and the guided door leaves."""
    pieces = piece_map(by_part)
    links = links_between(pieces)
    roots = [name for name, triangles in pieces.items() if abs(triangles.reshape(-1, 3)[:, 2].min()) <= GROUND_TOLERANCE]
    reached, frontier = set(roots), list(roots)
    while frontier:
        for other in links[frontier.pop()] - reached:
            reached.add(other)
            frontier.append(other)
    return [f"{name} is a piece not connected to the ground" for name in pieces if name not in reached]


def support_problems(by_part):
    return seat_problems(by_part) + guide_problems(by_part) + connectivity_problems(by_part)
