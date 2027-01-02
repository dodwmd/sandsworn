"""Periodic scatter of loose angular clasts for the scree texture: separate stones on a matrix, never a tessellation.

Each clast is a convex polygon cut by five to seven half planes. Clasts of three size classes are thrown onto a torus so
none overlaps another by more than a sliver, and the gaps between them stay open matrix. `signed_px` is the signed
distance to the nearest clast edge in texels (positive inside a clast, negative in the matrix).
"""

from typing import NamedTuple

import numpy as np

SIZE_CLASSES = ((6, 30.0, 44.0), (24, 15.0, 26.0), (110, 6.0, 11.0))
SPACING = 0.9
ATTEMPTS = 60
MATRIX_FLOOR = -12.0
SIDES = (5, 7)
FACET_SPAN = 0.5
ELONGATION = 0.9


class Clast(NamedTuple):
    centre: np.ndarray
    radius: float
    normals: np.ndarray
    offsets: np.ndarray
    value: float
    direction: np.ndarray
    frame: np.ndarray


class ClastField(NamedTuple):
    signed_px: np.ndarray
    value: np.ndarray
    tilt: np.ndarray


def torus_gap(a, b, size):
    delta = np.abs(a - b)
    return np.hypot(*np.minimum(delta, size - delta))


def make_clast(rng, centre, radius):
    sides = int(rng.integers(SIDES[0], SIDES[1] + 1))
    angles = 2.0 * np.pi * (np.arange(sides) + rng.random(sides) * 0.6) / sides
    normals = np.stack([np.cos(angles), np.sin(angles)], axis=1)
    offsets = radius * (0.55 + 0.45 * rng.random(sides))
    heading, turn = rng.random() * 2.0 * np.pi, rng.random() * np.pi
    stretch = 1.0 + ELONGATION * rng.random()
    frame = np.array([[np.cos(turn), np.sin(turn)], [-np.sin(turn) / stretch, np.cos(turn) / stretch]])
    return Clast(centre, radius, normals, offsets, rng.random(), np.array([np.cos(heading), np.sin(heading)]), frame)


def scatter(size, seed):
    rng = np.random.default_rng(seed)
    placed = []
    for count, low, high in SIZE_CLASSES:
        for _ in range(count):
            radius = low + (high - low) * rng.random()
            for _ in range(ATTEMPTS):
                centre = rng.random(2) * size
                if all(torus_gap(centre, other.centre, size) > SPACING * (radius + other.radius) for other in placed):
                    placed.append(make_clast(rng, centre, radius))
                    break
    return placed


def paint(field, clast, size):
    """Raise `field` where this clast is nearer the surface, inside a window around it wrapped on the torus."""
    reach = int(np.ceil(clast.radius * 1.4)) + 6
    cx, cy = np.round(clast.centre).astype(int)
    rows = (np.arange(cy - reach, cy + reach + 1)) % size
    columns = (np.arange(cx - reach, cx + reach + 1)) % size
    dx, dy = np.meshgrid(np.arange(-reach, reach + 1) + (cx - clast.centre[0]), np.arange(-reach, reach + 1) + (cy - clast.centre[1]))
    local_x = dx * clast.frame[0, 0] + dy * clast.frame[0, 1]
    local_y = dx * clast.frame[1, 0] + dy * clast.frame[1, 1]
    along = local_x[..., None] * clast.normals[:, 0] + local_y[..., None] * clast.normals[:, 1]
    signed = (clast.offsets - along).min(axis=-1)
    tilt = (dx * clast.direction[0] + dy * clast.direction[1]) / clast.radius * FACET_SPAN
    window = np.ix_(rows, columns)
    closer = signed > field.signed_px[window]
    field.signed_px[window] = np.where(closer, signed, field.signed_px[window])
    field.value[window] = np.where(closer, clast.value, field.value[window])
    field.tilt[window] = np.where(closer, tilt, field.tilt[window])


def clast_field(size, seed):
    field = ClastField(np.full((size, size), MATRIX_FLOOR, np.float32), np.zeros((size, size), np.float32), np.zeros((size, size), np.float32))
    for clast in scatter(size, seed):
        paint(field, clast, size)
    return field
