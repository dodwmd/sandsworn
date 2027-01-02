"""TEAM band width and frame member diameter of the Tessarine lifter GLBs (pure numpy).

A TEAM island is a strip: its area A and boundary length B give the rectangle of the same area and perimeter, with sides
w <= L and w + L = B / 2, w x L = A. `w` is the band width across the surface and `L` its length, whatever the bend, so
the width is not read off a bounding box (chapter 00 2.3: no stripe under 0.10 tile, every island at least 0.25 tile).
Members (chapter 11 T1: at least 0.15 across on fliers) are measured by the perpendicular extents of each welded tube.
"""

import numpy as np

import meridian_bulwark_tank_check as kit
import tess_harvester_islands as islands

BAND_MIN_WIDTH = 0.10
BAND_MIN_LENGTH = 0.25
MEMBER_DIAMETER_MIN = 0.15
PENTAGON_MIN_WIDTH = (1 + np.cos(np.pi / 5)) / 2
MEMBER_EXTENT_MIN = MEMBER_DIAMETER_MIN * PENTAGON_MIN_WIDTH


def triangle_area(triangles):
    return float(np.linalg.norm(np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0]), axis=1).sum() / 2)


def boundary_length(triangles):
    """Total length of the edges that belong to exactly one triangle of the island."""
    keys = np.round(triangles, islands.DECIMALS)
    edges = {}
    for tri in keys:
        for a, b in ((0, 1), (1, 2), (2, 0)):
            key = tuple(sorted((tuple(tri[a]), tuple(tri[b]))))
            edges[key] = edges.get(key, 0) + 1
    return float(sum(np.linalg.norm(np.subtract(a, b)) for (a, b), count in edges.items() if count == 1))


def band_sides(triangles):
    """(width, length) of the strip rectangle with the island's area and boundary."""
    half = boundary_length(triangles) / 2
    width = (half - np.sqrt(max(half * half - 4 * triangle_area(triangles), 0.0))) / 2
    return float(width), float(half - width)


def team_bands(glb):
    """[(description, width, length)] of every connected TEAM island, mirror pairs kept apart."""
    triangles = islands.team_triangles(glb)
    out = []
    for members in islands.components(triangles):
        width, length = band_sides(triangles[members])
        out.append((islands.island_of(triangles[members]).describe(), width, length))
    return out


def band_problems(glb):
    return [f"{what}: width {w:.3f} x length {n:.3f}" for what, w, n in team_bands(glb) if w < BAND_MIN_WIDTH or n < BAND_MIN_LENGTH]


def tube_extent(points):
    """Smallest perpendicular extent of a welded tube: the smaller of its second and third principal extents."""
    centred = points - points.mean(axis=0)
    axes = np.linalg.svd(centred, full_matrices=False)[2]
    extents = np.ptp(centred @ axes.T, axis=0)
    return float(extents[1:].min())


def member_extents(glb, names):
    """{name: thinnest perpendicular extent over the welded tubes of the node} for the named nodes that exist."""
    out = {}
    for name in (n for n in names if glb.has(n)):
        triangles = kit.world_triangles(glb, glb.named(name))
        out[name] = min(tube_extent(np.unique(np.round(triangles[m].reshape(-1, 3), islands.DECIMALS), axis=0)) for m in islands.components(triangles))
    return out


def member_problems(glb, names):
    return [f"{n} {e:.3f}" for n, e in member_extents(glb, names).items() if e < MEMBER_EXTENT_MIN]
