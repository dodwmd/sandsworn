"""Seamless numpy fields for the chasm maps: periodic value noise and periodic Voronoi.

Every field is a function of the unit torus, so it tiles in both axes. Randomness comes from the integer hash in chasm_noise,
never from a library random stream. Arrays are indexed [row, column]; row 0 is the top of the image.
"""

import numpy as np

from chasm_noise import hash01


def lattice(cells_y, cells_x, seed):
    return np.array([[hash01(seed, x, y) for x in range(cells_x)] for y in range(cells_y)])


def axis_fade(size, cells):
    coordinate = np.arange(size) * cells / size
    cell = np.floor(coordinate).astype(int)
    fraction = coordinate - cell
    return cell % cells, (cell + 1) % cells, fraction * fraction * (3.0 - 2.0 * fraction)


def periodic_noise(size, cells_x, cells_y, seed):
    """Smooth value noise on the torus with its own feature count per axis, values 0..1."""
    grid = lattice(cells_y, cells_x, seed)
    x_low, x_high, x_fade = axis_fade(size, cells_x)
    y_low, y_high, y_fade = axis_fade(size, cells_y)
    across, down = x_fade[None, :], y_fade[:, None]
    top = grid[y_low][:, x_low] * (1 - across) + grid[y_low][:, x_high] * across
    bottom = grid[y_high][:, x_low] * (1 - across) + grid[y_high][:, x_high] * across
    return top * (1 - down) + bottom * down


def fractal(size, cells_x, cells_y, seed, octaves):
    total, weight, amplitude = 0.0, 0.0, 1.0
    for octave in range(octaves):
        scale = 2**octave
        total = total + amplitude * periodic_noise(size, cells_x * scale, cells_y * scale, seed + octave)
        weight += amplitude
        amplitude *= 0.5
    return total / weight


def smoothstep(edge0, edge1, value):
    t = np.clip((value - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def voronoi(size, cells, seed, jitter):
    """Nearest and second nearest feature distance in cell units, and a 0..1 value per nearest cell."""
    values = lattice(cells, cells, seed)
    jitter_x, jitter_y = lattice(cells, cells, seed + 1000) - 0.5, lattice(cells, cells, seed + 2000) - 0.5
    axis = (np.arange(size) + 0.5) * cells / size
    px, py = axis[None, :], axis[:, None]
    base_x, base_y = np.floor(px).astype(int), np.floor(py).astype(int)
    first = np.full((size, size), 1e9)
    second = np.full((size, size), 1e9)
    value = np.zeros((size, size))
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            cx, cy = base_x + dx, base_y + dy
            wrapped_x, wrapped_y = cx % cells, cy % cells
            fx = cx + 0.5 + jitter * jitter_x[wrapped_y, wrapped_x]
            fy = cy + 0.5 + jitter * jitter_y[wrapped_y, wrapped_x]
            distance = np.hypot(px - fx, py - fy)
            closer = distance < first
            value = np.where(closer, values[wrapped_y, wrapped_x], value)
            second = np.where(closer, first, np.minimum(second, distance))
            first = np.where(closer, distance, first)
    return first, second, value
