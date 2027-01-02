"""Seating and connectivity of structure parts in one GLB (plain Python, numpy); the layout supplies the tables.

`supports` maps each part to the parts it stands on. A part is seated when at least three non-collinear points of it lie on the
surface of its supports (barracks_support.contact_points: a vertex of one within 2 mm of a triangle of the other), so a roof that
floats or a stack that stops short of its roof fails in every state; `required` names the supports a part must also touch one by one
(a corbel carries the roof edge as well as standing on its wall). A guided part (a door leaf) has no contact by design:
`guides` gives, per part, the intervals its bounds must stay in. Connectivity joins every pair of welded pieces that touch, plus
each guided part to its holds, and every piece must reach the ground (a point at z 0) through them.
"""

import itertools

import numpy as np

import barracks_support as contact

WELD_DECIMALS = 4
GROUND_TOLERANCE = 0.001
GUIDE_MARGIN = 0.005


def seat_problems(by_part, supports, required=None):
    """Each part must touch its supports taken together; a part in `required` must also touch each support listed there alone."""
    problems = []
    for name, bases in supports.items():
        if name not in by_part:
            continue
        points = [contact.contact_points(by_part[name], by_part[base]) for base in bases if base in by_part]
        found = np.vstack(points) if points else np.zeros((0, 3))
        if contact.spread(found) < contact.MIN_SPREAD:
            problems.append(f"{name} is unseated: {len(found)} contact points with {', '.join(bases)}")
    for name, bases in (required or {}).items():
        for base in bases:
            if name in by_part and base in by_part and contact.spread(contact.contact_points(by_part[name], by_part[base])) < contact.MIN_SPREAD:
                problems.append(f"{name} does not touch {base}")
    return problems


def guide_problems(by_part, guides):
    """A guided part's lowest corner stays in [low_min, low_max] and its highest in [high_min, high_max] on every axis."""
    problems = []
    for name, (low_min, low_max, high_min, high_max) in guides.items():
        if name not in by_part:
            continue
        low, high = contact.bounds(by_part[name])
        if np.any(low < low_min) or np.any(low > low_max) or np.any(high < high_min) or np.any(high > high_max):
            problems.append(f"{name} leaves its guide: low {np.round(low, 3).tolist()}, high {np.round(high, 3).tolist()}")
    return problems


def leaf_guide(keep, wall_thickness, floor, sink, head, margin=GUIDE_MARGIN):
    """The guide of a door leaf in the south wall of the hall `keep` (x0, x1, y0, y1): inside the wall ends and the wall thickness,
    its lowest corner sunk under the floor by at most `sink` but not above the floor, its highest under the head."""
    low_min = np.array([keep[0] + margin, keep[2] + margin, floor - sink - margin])
    low_max = np.array([np.inf, np.inf, floor])
    high_max = np.array([keep[1] - margin, keep[2] + wall_thickness - margin, head + margin])
    return low_min, low_max, np.full(3, -np.inf), high_max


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


def links_between(pieces, guided):
    links = {name: set() for name in pieces}
    for a, b in itertools.combinations(pieces, 2):
        if len(contact.contact_points(pieces[a], pieces[b])):
            links[a].add(b)
            links[b].add(a)
    for leaf, holds in guided.items():
        for a, b in itertools.product(pieces, repeat=2):
            if owner(a) == leaf and owner(b) in holds:
                links[a].add(b)
                links[b].add(a)
    return links


def connectivity_problems(by_part, guided):
    """Welded pieces that do not reach the ground through touching pieces and the guided parts."""
    pieces = piece_map(by_part)
    links = links_between(pieces, guided)
    roots = [name for name, triangles in pieces.items() if abs(triangles.reshape(-1, 3)[:, 2].min()) <= GROUND_TOLERANCE]
    reached, frontier = set(roots), list(roots)
    while frontier:
        for other in links[frontier.pop()] - reached:
            reached.add(other)
            frontier.append(other)
    return [f"{name} is a piece not connected to the ground" for name in pieces if name not in reached]


def support_problems(by_part, supports, guides, guided, required=None):
    return seat_problems(by_part, supports, required) + guide_problems(by_part, guides) + connectivity_problems(by_part, guided)
