"""TEAM zone checks on one structure GLB (plain Python with numpy, no Blender).

Islands are the connected components of TEAM triangles (triangles that share a corner position, whatever part they belong to);
none is merged by name. Each island must reach 0.30 tile in its longest extent (chapter 00 2.3, structures) and the count stays within
MAX_ISLANDS. The share is the TEAM pixels over the model pixels of the RTS camera (22 tiles, pitch 30 degrees, 1080p), from the
rear (azimuth 180) and as the mean of 8 azimuths; it must sit in the band of the size class (chapter 00 2.3: small 10 to 14 percent, medium
8 to 12, large 6 to 10) at wear 100 and wear 60 (the damaged states are measured and printed).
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


def islands(triangles, flags):
    """Bounding boxes (low, high) of the connected components of the TEAM triangles."""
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
        groups.setdefault(find(corner_keys[0]), []).append(tri.reshape(-1, 3))
    return [(np.vstack(points).min(axis=0), np.vstack(points).max(axis=0)) for points in groups.values()]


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


def team_problems(model, size_class):
    triangles, flags = triangles_with_team(model)
    found, problems = island_problems(triangles, flags)
    print(f"TEAM_ISLANDS wear={model.wear} count={len(found)} extents={[round(float((high - low).max()), 2) for low, high in found]}")
    return problems + share_problems(model, triangles, flags, size_class)
