"""TEAM zone checks on one structure GLB (plain Python with numpy, no Blender).

Islands are the connected components of TEAM triangles (triangles that share a corner position, whatever part they belong to);
none is merged by name. Each island must reach 0.30 tile in its longest extent (chapter 00 2.3, structures) and the count stays within
MAX_ISLANDS. The share is the TEAM pixels over the model pixels of the RTS camera (22 tiles, pitch 30 degrees, 1080p), from the
rear (azimuth 180) and as the mean of 8 azimuths; it must sit in the band of the size class (chapter 00 2.3: small 10 to 14
percent, medium 8 to 12, large 6 to 10) at wear 100 and wear 60 (the damaged states are measured and printed). A caller may also ask
for a minimum mean island width (`island_width`: twice the area over the boundary length, so a band reads its own width).
"""

import numpy as np

import barracks_raster as shots
from compare_glb import accessor

MIN_EXTENT = 0.30
MAX_ISLANDS = 3
BANDS = {"small": (10.0, 14.0), "medium": (8.0, 12.0), "large": (6.0, 10.0)}
BAND_WEARS = (100, 60)
AZIMUTHS = tuple(range(0, 360, 45))
REAR = 180
KEY_DECIMALS = 3


def triangles_with_team(model):
    """World triangles (n, 3, 3) and a flag per triangle that is TEAM on all three corners."""
    soup, flags = [], []
    for node in model.parts.values():
        points, colours = model.corner_data(node)
        prims = model.doc["meshes"][model.doc["nodes"][node]["mesh"]]["primitives"]
        order = np.concatenate([accessor(model.doc, model.bin, p["indices"]).ravel().reshape(-1, 3) for p in prims])
        soup.append(points[order])
        flags.append(np.all(colours[order, 0] > 0.5, axis=1))
    return np.concatenate(soup), np.concatenate(flags)


def island_triangles(triangles, flags):
    """The connected components of the TEAM triangles, each as an (n, 3, 3) array."""
    team = triangles[flags]
    parent = {}

    def find(key):
        while parent.setdefault(key, key) != key:
            parent[key] = parent[parent[key]]
            key = parent[key]
        return key

    keys = [[tuple(np.round(p, KEY_DECIMALS)) for p in tri] for tri in team]
    for corner_keys in keys:
        for other in corner_keys[1:]:
            parent[find(other)] = find(corner_keys[0])
    groups = {}
    for tri, corner_keys in zip(team, keys):
        groups.setdefault(find(corner_keys[0]), []).append(tri)
    return [np.array(group) for group in groups.values()]


def islands(triangles, flags):
    """Bounding boxes (low, high) of the connected components of the TEAM triangles."""
    return [(group.reshape(-1, 3).min(axis=0), group.reshape(-1, 3).max(axis=0)) for group in island_triangles(triangles, flags)]


def island_width(group):
    """Mean width of an island: twice its surface area over the length of its boundary (a strip of width w reads w)."""
    area = 0.5 * np.linalg.norm(np.cross(group[:, 1] - group[:, 0], group[:, 2] - group[:, 0]), axis=1).sum()
    edges = {}
    for triangle in group:
        for a, b in ((0, 1), (1, 2), (2, 0)):
            key = tuple(sorted((tuple(np.round(triangle[a], KEY_DECIMALS)), tuple(np.round(triangle[b], KEY_DECIMALS)))))
            edges[key] = edges.get(key, 0) + 1
    boundary = sum(np.linalg.norm(np.array(a) - np.array(b)) for (a, b), count in edges.items() if count == 1)
    return 2 * area / boundary


def width_problems(triangles, flags, minimum):
    widths = [island_width(group) for group in island_triangles(triangles, flags)]
    print(f"TEAM_WIDTHS widths={[round(float(w), 3) for w in widths]}")
    return [f"TEAM island is {w:.3f} wide, at least {minimum}" for w in widths if w < minimum]


def island_problems(triangles, flags):
    found = islands(triangles, flags)
    problems = [f"{len(found)} TEAM islands, at most {MAX_ISLANDS}"] if len(found) > MAX_ISLANDS else []
    for low, high in found:
        if (high - low).max() < MIN_EXTENT:
            problems.append(f"TEAM island at {np.round((low + high) / 2, 2).tolist()} is {(high - low).max():.2f} tile across, at least {MIN_EXTENT}")
    return found, problems


def share(triangles, flags, azimuth):
    """Percent of model pixels showing TEAM at the RTS camera."""
    centre = (triangles.reshape(-1, 3).min(axis=0) + triangles.reshape(-1, 3).max(axis=0)) / 2
    index, _ = shots.nearest(triangles - centre, shots.rts_view(azimuth))
    shown = index[index >= 0]
    return 100.0 * flags[shown].sum() / len(shown)


def share_problems(model, triangles, flags, size_class):
    rear = share(triangles, flags, REAR)
    mean = float(np.mean([share(triangles, flags, azimuth) for azimuth in AZIMUTHS]))
    print(f"TEAM_SHARE wear={model.wear} rear={rear:.1f} mean={mean:.1f}")
    if model.wear not in BAND_WEARS:
        return []
    low, high = BANDS[size_class]
    return [f"TEAM share {name} {value:.1f} percent outside {low:g} to {high:g} ({size_class})" for name, value in (("rear", rear), ("mean", mean)) if not low <= value <= high]


def team_problems(model, size_class, min_width=None):
    """Island, share and (when `min_width` is given) band width problems of one model."""
    triangles, flags = triangles_with_team(model)
    found, problems = island_problems(triangles, flags)
    if min_width is not None:
        problems += width_problems(triangles, flags, min_width)
    print(f"TEAM_ISLANDS wear={model.wear} count={len(found)} extents={[round(float((high - low).max()), 2) for low, high in found]}")
    return problems + share_problems(model, triangles, flags, size_class)
