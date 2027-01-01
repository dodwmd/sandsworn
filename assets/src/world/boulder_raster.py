"""Composite and margin for grouped bakes (pure numpy).

The cracked boulder is baked in two groups so that the two faces of a fracture never occlude each other's bake rays.
Each group is baked alone with margin 0 from a low poly that holds only its faces, so the texels it baked (emission
colour above zero; a missed ray stays black) are exactly the texels it owns. The groups are merged by those masks, and
every empty texel within reach of a baked one takes its nearest neighbour's value, which also heals rays that missed.
"""

import numpy as np


def baked_texels(colour):
    return colour[..., :3].max(axis=-1) > 2e-3


def extend_margin(image, covered, pixels):
    """Fill the uncovered texels within `pixels` steps of a covered one with that neighbour's value."""
    image, covered = image.copy(), covered.copy()
    shifts = ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1))
    for _ in range(pixels):
        fresh = covered.copy()
        for dy, dx in shifts:
            source = np.roll(covered, (dy, dx), axis=(0, 1))
            take = source & ~fresh
            image[take] = np.roll(image, (dy, dx), axis=(0, 1))[take]
            fresh |= take
        covered = fresh
    return image
