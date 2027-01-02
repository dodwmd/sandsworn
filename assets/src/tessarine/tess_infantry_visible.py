"""Visible surface area of every triangle of a soup, seen from the RTS camera angles (numpy only).

Parallel views from 16 azimuths at 30 and 45 degrees above the ground, each rastered into an id buffer at a 0.006 tile pitch.
A pixel adds pitch^2 / cos(angle to the surface normal) of surface area to the triangle it shows, so the area of a triangle is
what the camera sees of it, averaged over the views. A face that no view reaches (the inner skin of a cloth slab, the frame
inside the coat) has zero weight.
"""

import numpy as np

import structure_seal as raster

ELEVATIONS = (30, 45)
AZIMUTHS = 16
PITCH = 0.006
GRAZING = 0.15


def view_directions():
    for elevation in np.radians(ELEVATIONS):
        for angle in np.arange(AZIMUTHS) * 2 * np.pi / AZIMUTHS:
            yield -np.array([np.cos(elevation) * np.cos(angle), np.cos(elevation) * np.sin(angle), np.sin(elevation)])


def id_buffer(flat, origin, shape):
    depth, ids = np.full(shape, np.inf), np.full(shape, -1)
    for index, tri in enumerate(flat):
        covered = raster.covered_pixels(tri, origin, shape, PITCH)
        if covered is None:
            continue
        rows, cols, z = covered
        nearer = z < depth[rows, cols]
        depth[rows[nearer], cols[nearer]] = z[nearer]
        ids[rows[nearer], cols[nearer]] = index
    return ids


def unit_normals(triangles):
    cross = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    return cross / np.maximum(np.linalg.norm(cross, axis=1, keepdims=True), 1e-12)


def triangle_areas(triangles):
    cross = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    return np.linalg.norm(cross, axis=1) / 2


def view_area(triangles, normals, direction):
    view = raster.parallel_view(direction)
    flat = view.project(triangles.reshape(-1, 3)).reshape(-1, 3, 3)
    origin = flat[:, :, :2].reshape(-1, 2).min(axis=0) - PITCH * 0.37
    extent = flat[:, :, :2].reshape(-1, 2).max(axis=0) - origin
    ids = id_buffer(flat, origin, (int(extent[1] / PITCH) + 2, int(extent[0] / PITCH) + 2))
    counts = np.bincount(ids[ids >= 0], minlength=len(triangles))
    facing = np.maximum(np.abs(normals @ direction), GRAZING)
    return counts * PITCH**2 / facing


def visible_area(triangles):
    """(n,) surface area each triangle shows on average per view."""
    normals = unit_normals(triangles)
    total = sum(view_area(triangles, normals, direction) for direction in view_directions())
    return total / (len(ELEVATIONS) * AZIMUTHS)
