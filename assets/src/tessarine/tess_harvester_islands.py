"""TEAM islands of a Tessarine GLB: connected TEAM triangles, a mirrored or symmetric set counted as one.

An island is a set of TEAM triangles (COLOR_0 red above 0.5 on every corner) joined through shared world positions. Chapter 11
section 6 bounds the islands at 3 per model and asks each for at least 0.25 tile across and no stripe under 0.10 tile.
"""

from collections import namedtuple

import numpy as np

import meridian_bulwark_tank_check as kit
from tess_atlas import VISIBLE_SCALE

DECIMALS = 3


class Island(namedtuple("Island", "centre longest second count")):
    def describe(self):
        return f"{self.count} tris at {np.round(self.centre, 2).tolist()} {self.longest:.2f} x {self.second:.2f}"


def in_hidden_patch(uv):
    """Triangles whose corners all lie in the shared hidden-face strip."""
    return ((uv[..., 0] >= VISIBLE_SCALE) & (uv[..., 1] <= 1 - VISIBLE_SCALE)).all(axis=1)


def team_triangles(glb):
    """World triangles of the visible TEAM faces; undersides on the hidden patch are not part of any island."""
    out = []
    for index in glb.mesh_nodes():
        prim = glb.doc["meshes"][glb.nodes[index]["mesh"]]["primitives"][0]
        order = glb.accessor(prim["indices"]).reshape(-1, 3)
        red = glb.accessor(prim["attributes"]["COLOR_0"])[:, 0][order]
        uv = glb.accessor(prim["attributes"]["TEXCOORD_0"])[order]
        out.append(kit.world_triangles(glb, index)[(red > 0.5).all(axis=1) & ~in_hidden_patch(uv)])
    return np.concatenate(out)


def components(triangles):
    keys = np.round(triangles.reshape(-1, 3), DECIMALS)
    _, ids = np.unique(keys, axis=0, return_inverse=True)
    ids = ids.reshape(-1, 3)
    parent = list(range(ids.max() + 1))

    def find(node):
        while parent[node] != node:
            parent[node] = parent[parent[node]]
            node = parent[node]
        return node

    for a, b, c in ids:
        parent[find(a)] = find(b)
        parent[find(b)] = find(c)
    roots = np.array([find(a) for a in ids[:, 0]])
    return [np.flatnonzero(roots == r) for r in np.unique(roots)]


def island_of(triangles):
    points = triangles.reshape(-1, 3)
    extent = np.sort(points.max(axis=0) - points.min(axis=0))[::-1]
    return Island(points.mean(axis=0), float(extent[0]), float(extent[1]), len(triangles))


def team_islands(glb):
    """Islands after merging each mirror pair (same height and depth, opposite x, same size) into one set."""
    triangles = team_triangles(glb)
    found = [island_of(triangles[members]) for members in components(triangles)]
    sets = {}
    for island in found:
        key = (round(abs(island.centre[0]), 1), round(island.centre[1], 1), round(island.centre[2], 1), island.count)
        sets.setdefault(key, island)
    return list(sets.values())
