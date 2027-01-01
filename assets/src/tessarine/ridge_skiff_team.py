"""TEAM pixel share and TEAM islands of a ridge skiff GLB at the RTS camera (numpy only, own rasteriser).

The camera is the RTS view: pitch 30 degrees, vertical fov 0.8 rad, 22 tiles from the target, 1080p, supersampled 4x in a
window around the model. A pixel is TEAM when the vertex colour R interpolated on the nearest surface is at least one half.
Share is TEAM pixels over model pixels. An island is a part that carries TEAM (the sail shows a face on each side, still one
construction); a part that mirrors another across x = 0 counts with it as one island.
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


def team_centres(model):
    """Mean TEAM face position per part that carries TEAM (every corner of a face has R at or above the level)."""
    out = []
    for node in model.parts().values():
        indices = model.indices(node)
        reds = model.corner_colours(node)[:, 0][indices]
        faces = model.world_vertices(node)[indices][(reds >= TEAM_LEVEL).all(axis=1)]
        if len(faces):
            out.append(faces.reshape(-1, 3).mean(axis=0))
    return out


def island_count(model):
    """One island per part with TEAM; a part that mirrors another across x = 0 counts with it as one."""
    centres = team_centres(model)
    mirrored = [False] * len(centres)
    for i, a in enumerate(centres):
        for j in range(i + 1, len(centres)):
            partner = np.array([-a[0], a[1], a[2]])
            if not (mirrored[i] or mirrored[j]) and abs(partner - centres[j]).max() < MIRROR_TOLERANCE and abs(a[0]) > MIRROR_TOLERANCE:
                mirrored[j] = True
    return len(centres) - sum(mirrored)
