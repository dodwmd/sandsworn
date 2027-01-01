"""Depth and AO mask of 5.7, 256 px RGBA, seamless: R floor depth shading, G crack width noise, B rim wear, A spare (255).

R is the only channel a shader reads: it shades the crack floor (the valley floor is not multiplied). G and B are baked for the
backlog and are spare today. The mask covers 4 by 4 tiles like the floor. Channels are periodic fractal noise from chasm_field.
"""

import numpy as np

from chasm_field import fractal

SIZE = 256


def build_depth_mask():
    shading = 0.6 + 0.4 * fractal(SIZE, 4, 4, 71, 3)
    width = fractal(SIZE, 6, 6, 72, 4)
    wear = np.clip((fractal(SIZE, 8, 8, 73, 4) - 0.35) / 0.3, 0.0, 1.0)
    channels = np.stack([shading, width, wear, np.ones((SIZE, SIZE))], axis=-1)
    return np.floor(channels * 255.0 + 0.5).astype(np.uint8)
