"""Periodic 2D Worley cells for the salt-pan plates: straight borders, a border distance that is zero only on a border, no ghost arcs.

A jittered grid of points on a torus. Every pixel looks at the 3 by 3 nearest grid cells, wrapped, and keeps the two
closest points, so the border between plates is a straight bisector and F2 - F1 is zero only on a real border.
"""

import numpy as np

NEIGHBOURS = [(row, column) for row in (-1, 0, 1) for column in (-1, 0, 1)]


def grid_points(cells, seed, jitter):
    rng = np.random.default_rng(seed)
    centres = (np.indices((cells, cells)).transpose(1, 2, 0)[..., ::-1] + 0.5) / cells
    return centres + (rng.random((cells, cells, 2)) - 0.5) * jitter / cells, rng.random((cells, cells))


def candidate(points, cell_of, row_offset, column_offset, cells):
    """Point of the neighbouring grid cell for every pixel, unwrapped to sit next to the pixel's own cell."""
    rows = cell_of[:, None] + row_offset
    columns = cell_of[None, :] + column_offset
    wrapped = points[rows % cells, columns % cells].copy()
    wrapped[..., 1] += rows // cells
    wrapped[..., 0] += columns // cells
    return wrapped, (rows % cells, columns % cells)


def plates(size, cells, seed, jitter):
    """Return (0.5 * (F2 - F1) in texels, a lower bound of the distance to the nearest plate border that is zero on it, random value of the nearest plate)."""
    points, randoms = grid_points(cells, seed, jitter)
    coord = (np.arange(size, dtype=np.float32) + 0.5) / size
    cell_of = np.minimum((coord * cells).astype(int), cells - 1)
    first = np.full((size, size), np.inf, dtype=np.float32)
    second = first.copy()
    nearest = np.zeros((size, size), dtype=np.float32)
    for row_offset, column_offset in NEIGHBOURS:
        point, (rows, columns) = candidate(points, cell_of, row_offset, column_offset, cells)
        distance = np.hypot(point[..., 0] - coord[None, :], point[..., 1] - coord[:, None]).astype(np.float32)
        closer = distance < first
        second = np.where(closer, first, np.minimum(second, distance))
        nearest = np.where(closer, randoms[rows, columns], nearest)
        first = np.minimum(first, distance)
    return 0.5 * (second - first) * size, nearest
