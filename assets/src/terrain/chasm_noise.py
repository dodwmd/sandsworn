"""Seeded integer hash and smooth 1D value noise for the chasm piece wobble. Never uses id(), set order or random."""

import math

MASK = 0xFFFFFFFFFFFFFFFF


def hash01(*values):
    state = 0x9E3779B97F4A7C15
    for value in values:
        state = (state ^ (value & MASK)) * 0xBF58476D1CE4E5B9 & MASK
        state ^= state >> 29
        state = state * 0x94D049BB133111EB & MASK
        state ^= state >> 32
    return (state & 0xFFFFFF) / float(0x1000000)


def smoothstep(edge0, edge1, value):
    t = min(max((value - edge0) / (edge1 - edge0), 0.0), 1.0)
    return t * t * (3.0 - 2.0 * t)


def noise1(seed, position):
    """Smooth value noise in 0..1 along one axis."""
    cell = math.floor(position)
    fraction = position - cell
    fade = fraction * fraction * (3.0 - 2.0 * fraction)
    low, high = hash01(seed, cell), hash01(seed, cell + 1)
    return low + (high - low) * fade
