"""TEAM pixel share and TEAM islands of a ridge skiff GLB at the RTS camera (numpy only, own rasteriser).

The camera is the RTS view: pitch 30 degrees, vertical fov 0.8 rad, 22 tiles from the target, 1080p, supersampled 4x in a
window around the model. A pixel is TEAM when the vertex colour R interpolated on the nearest surface is at least one half.
Share is TEAM pixels over model pixels. An island is a connected component of TEAM faces (welded positions, over every part);
two components that mirror each other across x = 0 count as one island.
"""

import math

import numpy as np

PITCH = math.radians(30.0)
FOV = 0.8
DISTANCE = 22.0
HEIGHT = 1080
SUPERSAMPLE = 4
WINDOW = 400
TEAM_LEVEL = 0.5
AZIMUTHS = tuple(range(0, 360, 45))
TARGET = np.array([0.0, 0.0, 0.2])
MIRROR_TOLERANCE = 0.02
WELD = 1e-3


def camera_basis(azimuth):
    a = math.radians(azimuth)
    direction = np.array([math.sin(a) * math.cos(PITCH), -math.cos(a) * math.cos(PITCH), math.sin(PITCH)])
    forward = -direction
    right = np.cross(forward, [0.0, 0.0, 1.0])
    right /= np.linalg.norm(right)
    return TARGET + direction * DISTANCE, forward, right, np.cross(right, forward)


def project(points, azimuth):
    eye, forward, right, up = camera_basis(azimuth)
    rel = points - eye
    depth = rel @ forward
    focal = (HEIGHT * SUPERSAMPLE / 2) / math.tan(FOV / 2)
    return np.c_[WINDOW / 2 + focal * (rel @ right) / depth, WINDOW / 2 - focal * (rel @ up) / depth], depth


def window_offset(azimuth, triangles):
    """Shift the projection so the model centre sits in the middle of the window."""
    centre = triangles.reshape(-1, 3).mean(axis=0)
    screen, _ = project(centre[None, :], azimuth)
    return np.array([WINDOW / 2, WINDOW / 2]) - screen[0]


def rasterise(triangles, team, azimuth):
    """Depth-tested fill: returns (covered mask, team mask) of the supersampled window."""
    shift = window_offset(azimuth, triangles)
    depth_buffer = np.full((WINDOW, WINDOW), np.inf)
    team_buffer = np.zeros((WINDOW, WINDOW))
    for tri, values in zip(triangles, team):
        screen, depth = project(tri, azimuth)
        screen = screen + shift
        fill_triangle(depth_buffer, team_buffer, screen, depth, values)
    covered = np.isfinite(depth_buffer)
    return covered, covered & (team_buffer >= TEAM_LEVEL)


def fill_triangle(depth_buffer, team_buffer, screen, depth, values):
    lo = np.maximum(np.floor(screen.min(axis=0)).astype(int), 0)
    hi = np.minimum(np.ceil(screen.max(axis=0)).astype(int) + 1, WINDOW)
    if (hi <= lo).any():
        return
    xs, ys = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5)
    (ax, ay), (bx, by), (cx, cy) = screen
    area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    if abs(area) < 1e-9:
        return
    w1 = ((xs - ax) * (cy - ay) - (cx - ax) * (ys - ay)) / area
    w2 = ((bx - ax) * (ys - ay) - (xs - ax) * (by - ay)) / area
    w0 = 1.0 - w1 - w2
    inside = (w0 >= 0) & (w1 >= 0) & (w2 >= 0)
    z = w0 * depth[0] + w1 * depth[1] + w2 * depth[2]
    window = np.s_[lo[1] : hi[1], lo[0] : hi[0]]
    nearer = inside & (z < depth_buffer[window])
    depth_buffer[window] = np.where(nearer, z, depth_buffer[window])
    team_buffer[window] = np.where(nearer, w0 * values[0] + w1 * values[1] + w2 * values[2], team_buffer[window])


def corner_triangles(model):
    """World triangles and the R colour at each corner, over every part."""
    tris, reds = [], []
    for node in model.parts().values():
        indices = model.indices(node)
        tris.append(model.world_vertices(node)[indices])
        reds.append(model.corner_colours(node)[:, 0][indices])
    return np.vstack(tris), np.vstack(reds)


def share(model, azimuth, cache=None):
    triangles, reds = cache or corner_triangles(model)
    covered, team = rasterise(triangles, reds, azimuth)
    return float(team.sum()) / max(int(covered.sum()), 1)


def shares(model):
    cache = corner_triangles(model)
    return {azimuth: share(model, azimuth, cache) for azimuth in AZIMUTHS}


def team_faces(model, node):
    """World triangles of the part whose three corners all carry TEAM (vertex colour R at or above the level)."""
    indices = model.indices(node)
    reds = model.corner_colours(node)[:, 0][indices]
    return model.world_vertices(node)[indices][(reds >= TEAM_LEVEL).all(axis=1)]


def weld_components(triangles):
    """Connected components of triangles that share a welded vertex position; returns one (n, 3, 3) array per component."""
    keys = np.round(triangles.reshape(-1, 3) / WELD).astype(np.int64)
    _, ids = np.unique(keys, axis=0, return_inverse=True)
    ids = ids.reshape(-1, 3)
    parent = list(range(int(ids.max()) + 1)) if len(ids) else []

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for tri in ids:
        for other in tri[1:]:
            parent[find(int(other))] = find(int(tri[0]))
    groups = {}
    for index, tri in enumerate(ids):
        groups.setdefault(find(int(tri[0])), []).append(index)
    return [triangles[members] for members in groups.values()]


def bounds(triangles):
    points = triangles.reshape(-1, 3)
    return points.min(axis=0), points.max(axis=0)


def mirrors(a, b):
    """Bounding boxes that are the mirror image of each other across x = 0."""
    (alow, ahigh), (blow, bhigh) = bounds(a), bounds(b)
    flipped = (np.array([-ahigh[0], alow[1], alow[2]]), np.array([-alow[0], ahigh[1], ahigh[2]]))
    return abs(flipped[0] - blow).max() < MIRROR_TOLERANCE and abs(flipped[1] - bhigh).max() < MIRROR_TOLERANCE and abs(alow[0] + ahigh[0]) > MIRROR_TOLERANCE


def extent(triangles):
    low, high = bounds(triangles)
    return float((high - low).max())


def islands(model):
    """TEAM islands: connected components of TEAM faces over every part, a mirrored pair of components counted as one.

    Each island is the list of its components, so `extent` of the island is the largest bounding box side of any of them."""
    triangles = [team_faces(model, node) for node in model.parts().values()]
    components = weld_components(np.vstack([t for t in triangles if len(t)])) if any(len(t) for t in triangles) else []
    sets, taken = [], [False] * len(components)
    for i, a in enumerate(components):
        if taken[i]:
            continue
        taken[i] = True
        partners = [j for j in range(i + 1, len(components)) if not taken[j] and mirrors(a, components[j])]
        for j in partners[:1]:
            taken[j] = True
        sets.append([a] + [components[j] for j in partners[:1]])
    return sets


def island_extents(model):
    return [min(extent(component) for component in island) for island in islands(model)]


def part_team_extents(model):
    """Largest TEAM bounding box side per part that carries TEAM faces."""
    found = {}
    for name, node in model.parts().items():
        faces = team_faces(model, node)
        if len(faces):
            found[name] = max(extent(component) for component in weld_components(faces))
    return found
