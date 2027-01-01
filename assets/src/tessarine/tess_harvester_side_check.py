"""Chapter 11 T2 void of a Tessarine vehicle GLB, measured on the side view.

The void counts background only where it is enclosed by the silhouette (not reachable from the border of the bounding
rectangle) or under the chassis between the two outer ground contacts (below the lowest non-wheel member of each column).
Outside-the-outline space and the space above the hull do not count. The share is taken over the bounding rectangle.
Side view axes: rows are z (up), columns are y (forward).
"""

import numpy as np

import meridian_bulwark_tank_check as kit
import slab_works_seal as raster

CELL = 0.005
WHEEL_PREFIX = "harvester_wheel_"
REAR_CONTACT, FRONT_CONTACT = "harvester_wheel_BL", "harvester_wheel_FL"


def side_triangles(glb, index):
    tris = kit.world_triangles(glb, index)
    return np.stack([tris[..., 1], tris[..., 2], tris[..., 0]], axis=-1)


def rasterise(triangles, lo, shape):
    covered = np.zeros(shape, bool)
    for tri in triangles:
        hit = raster.covered_pixels(tri, lo, shape, CELL)
        if hit is not None:
            covered[hit[0], hit[1]] = True
    return covered


def border_background(covered):
    """Background cells connected to the border of the rectangle through background."""
    rows, cols = covered.shape
    seen = np.zeros_like(covered)
    stack = [(r, c) for r in range(rows) for c in (0, cols - 1)] + [(r, c) for c in range(cols) for r in (0, rows - 1)]
    while stack:
        r, c = stack.pop()
        if 0 <= r < rows and 0 <= c < cols and not covered[r, c] and not seen[r, c]:
            seen[r, c] = True
            stack += [(r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)]
    return seen


def contact_columns(glb, lo, shape):
    """Column range between the rear and front ground contacts (the wheel centres)."""
    centres = [glb.world_vertices(glb.named(name))[:, 1].mean() for name in (REAR_CONTACT, FRONT_CONTACT)]
    first, last = (int((c - lo[0]) / CELL) for c in centres)
    return max(first, 0), min(last, shape[1] - 1)


def under_chassis(covered, frame_covered, columns):
    """Uncovered cells below the lowest frame cell of every column between the contacts."""
    under = np.zeros_like(covered)
    for column in range(columns[0], columns[1] + 1):
        filled = np.flatnonzero(frame_covered[:, column])
        under[: filled[0] if len(filled) else 0, column] = True
    return under & ~covered


def side_void(glb):
    """(total, enclosed, under chassis) shares of the bounding rectangle."""
    indices = glb.mesh_nodes()
    groups = {i: side_triangles(glb, i) for i in indices}
    every = np.concatenate(list(groups.values()))
    lo, hi = every[..., :2].reshape(-1, 2).min(axis=0), every[..., :2].reshape(-1, 2).max(axis=0)
    shape = (int(np.ceil((hi[1] - lo[1]) / CELL)) + 1, int(np.ceil((hi[0] - lo[0]) / CELL)) + 1)
    covered = rasterise(every, lo, shape)
    frame = [t for i, t in groups.items() if not glb.nodes[i]["name"].startswith(WHEEL_PREFIX)]
    frame_covered = rasterise(np.concatenate(frame), lo, shape)
    enclosed = ~covered & ~border_background(covered)
    under = under_chassis(covered, frame_covered, contact_columns(glb, lo, shape))
    return tuple(float(x.sum() / covered.size) for x in (enclosed | under, enclosed, under))
