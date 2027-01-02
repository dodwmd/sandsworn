"""Seating and connectivity of the parts of one structure GLB (plain Python with numpy; the declared tables come from the caller).

`supports` maps a part to what it stands on. A part is seated when at least three non-collinear points of it lie on the surface of
its supports (barracks_support.contact_points: a vertex of one within 2 mm of a triangle of the other), so a roof that floats or a
crane whose mast stops short of the roof fails in every state. `guided` maps a part that slides or turns in a guide (a door leaf in
the wall, a barrel in the gun port) to the parts that hold it: it is linked to them without touching, and its own guide check says
where it may be. Connectivity then joins every pair of welded pieces that touch, plus each guided part to its holders, and every
piece must reach the ground (a point at z 0) through them.
"""

import itertools

import numpy as np

import barracks_support as contact

WELD_DECIMALS = 4
GROUND_TOLERANCE = 0.001


def seat_problems(by_part, supports):
    problems = []
    for name, held_by in supports.items():
        if name not in by_part:
            continue
        points = [contact.contact_points(by_part[name], by_part[support]) for support in held_by if support in by_part]
        found = np.vstack(points) if points else np.zeros((0, 3))
        if contact.spread(found) < contact.MIN_SPREAD:
            problems.append(f"{name} is unseated: {len(found)} contact points with {', '.join(held_by)}")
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


def links_between(pieces, guided):
    links = {name: set() for name in pieces}
    for a, b in itertools.combinations(pieces, 2):
        if len(contact.contact_points(pieces[a], pieces[b])):
            links[a].add(b)
            links[b].add(a)
    for moving, holds in guided.items():
        for a, b in itertools.product(pieces, repeat=2):
            if owner(a) == moving and owner(b) in holds:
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
