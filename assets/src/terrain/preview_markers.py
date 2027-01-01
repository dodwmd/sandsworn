"""Unit-size scale markers: squares of 12, 24 and 40 px with their labels, drawn as pixels under the overview. Pure numpy.

The committed sheet is at 100 percent, where a square is exactly that many screen pixels; a smaller render scales the squares with the frame.
"""

import numpy as np

SIZES = (12, 24, 40)
STRIP_HEIGHT = 80
GAP = 40
DIGIT_SCALE = 3
BACKGROUND = (38, 34, 30)
INK = (232, 222, 200)
DIGITS = {
    "0": ("111", "101", "101", "101", "111"),
    "1": ("010", "110", "010", "010", "111"),
    "2": ("111", "001", "111", "100", "111"),
    "4": ("101", "101", "111", "001", "001"),
}


def glyph(digit, scale):
    rows = np.array([[int(cell) for cell in row] for row in DIGITS[digit]], dtype=bool)
    return np.kron(rows, np.ones((scale, scale), dtype=bool))


def label_mask(text, scale):
    spacing = np.zeros((5 * scale, scale), dtype=bool)
    parts = [part for digit in text for part in (glyph(digit, scale), spacing)]
    return np.concatenate(parts[:-1], axis=1)


def paste(strip, mask, top, left):
    strip[top : top + mask.shape[0], left : left + mask.shape[1]][mask] = INK


def marker_strip(width, percent):
    """RGB strip of the three squares left to right, each with its size in px written under it."""
    strip = np.empty((STRIP_HEIGHT * percent // 100, width, 3), dtype=np.uint8)
    strip[:] = BACKGROUND
    scale = max(1, DIGIT_SCALE * percent // 100)
    left = GAP * percent // 100
    for size in SIZES:
        pixels = max(1, size * percent // 100)
        strip[2 : 2 + pixels, left : left + pixels] = INK
        text = label_mask(str(size), scale)
        paste(strip, text, min(strip.shape[0] - text.shape[0], 2 + pixels + scale * 2), left)
        left += max(pixels, text.shape[1]) + GAP * percent // 100
    return strip
