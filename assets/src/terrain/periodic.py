"""Numpy helpers for arrays that tile: every shift wraps around, so no operation creates a seam."""

import numpy as np


def smoothstep(edge0, edge1, value):
    ratio = np.clip((value - edge0) / (edge1 - edge0), 0.0, 1.0)
    return ratio * ratio * (3.0 - 2.0 * ratio)


def blur(field, sigma):
    rows = np.fft.fftfreq(field.shape[0])[:, None]
    columns = np.fft.fftfreq(field.shape[1])[None, :]
    kernel = np.exp(-2.0 * (np.pi * sigma) ** 2 * (rows**2 + columns**2))
    return np.fft.ifft2(np.fft.fft2(field) * kernel).real


def shifted_maximum(field, shifts, axis):
    result = field
    for shift in shifts:
        result = np.maximum(result, np.roll(field, shift, axis=axis))
    return result


def dilate(mask, radius):
    """Maximum over the square of the given radius, as two separable passes."""
    spread = mask
    for axis in (0, 1):
        spread = shifted_maximum(spread, range(-radius, radius + 1), axis)
    return spread


def smear_east(mask, length):
    """Maximum over the pixels up to length to the west: the mask pushed downwind (east)."""
    return shifted_maximum(mask, range(length + 1), 1)


def gradient(height):
    """Central differences per texel: (east, south)."""
    east = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    south = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    return east, south


def box_down(pixels, factor):
    height, width = pixels.shape[:2]
    blocks = pixels.reshape(height // factor, factor, width // factor, factor, *pixels.shape[2:])
    return blocks.mean(axis=(1, 3))
