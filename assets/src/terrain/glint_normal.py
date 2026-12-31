"""Crystal rosette normal map, 128 px, one repeat per tile: OpenGL style (green up), tangent space on a flat plane."""

import math

import numpy as np

from periodic import gradient

FACET_NOISE_SHARE = 0.08
STRENGTH = 3.2
MAX_TILT_DEGREES = 24.0


def rosette_normal(field):
    height = field[..., 0] + FACET_NOISE_SHARE * field[..., 1]
    east, south = gradient(height)
    slope = np.hypot(east, south)
    cap = math.tan(math.radians(MAX_TILT_DEGREES))
    limited = cap * np.tanh(STRENGTH * slope / cap)
    scale = np.where(slope > 1e-9, limited / np.maximum(slope, 1e-9), 0.0)
    normal = np.stack([-east * scale, south * scale, np.ones_like(east)], axis=-1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    return np.floor((normal + 1.0) * 127.5 + 0.5).astype(np.uint8)
