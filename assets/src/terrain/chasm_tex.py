"""Chasm floor and wall albedo fields (art bible 1b.3, 5.7): tone only, so the shader's sun is not darkened twice.

Floor: silted sediment with wash ripples, gravel and a few thin mud cracks; one repeat covers 4 by 4 tiles.
Wall: horizontal strata of 0.05 to 0.12 tile that line up with the bedrock strata, a pebble foot above the crack floor and above
the valley floor; one repeat is one tile along the run and one tile of height, v 0 at the foot. The lit rim band is composited
after grading so the strata keep the wall albedo as their mean and the lip keeps its own hex (see chasm_bake).
Tone 0.5 is the base hex, 0 the shade and 1 the highlight.
"""

import numpy as np

import chasm_palette as cp
import palette
from chasm_field import fractal, periodic_noise, smoothstep, voronoi
from chasm_noise import hash01

CRACK_WIDTH = 0.05
PEBBLE_PRESENCE = 0.4


def ramp(tone, codes):
    """Linear RGB from a tone field: shade at 0, base at 0.5, highlight at 1, interpolated in linear light."""
    base, shade, highlight = (np.array(palette.hex_to_linear(code)) for code in codes)
    t = np.clip(tone, 0.0, 1.0)[..., None]
    low = shade + (base - shade) * np.clip(t * 2.0, 0.0, 1.0)
    return low + (highlight - base) * np.clip(t * 2.0 - 1.0, 0.0, 1.0)


def pebbles(size, cells, seed, presence):
    """Round pebbles on a Voronoi grid: body and ring masks."""
    near, _, value = voronoi(size, cells, seed, 0.9)
    held = (value > presence).astype(float)
    radius = 0.14 + 0.12 * np.clip((value - presence) / (1.0 - presence), 0.0, 1.0)
    body = (1.0 - smoothstep(radius - 0.04, radius + 0.04, near)) * held
    ring = (smoothstep(radius - 0.08, radius, near) - smoothstep(radius + 0.02, radius + 0.2, near)) * held
    return body, ring


def floor_tone(size):
    """Silted sediment: broad drifts, fine wash ripples, gravel, and a few thin mud cracks on a coarse grid."""
    near, far, plate = voronoi(size, 6, 61, 0.85)
    edge = far - near
    gap = smoothstep(0.46, 0.58, fractal(size, 5, 5, 62, 2))
    crack = (1.0 - smoothstep(0.0, CRACK_WIDTH, edge)) * gap
    silt = fractal(size, 4, 4, 63, 4)
    wash = periodic_noise(size, 16, 3, 66)
    grain = fractal(size, 120, 120, 64, 1)
    body, ring = pebbles(size, 34, 65, PEBBLE_PRESENCE)
    tone = 0.55 + (plate - 0.5) * 0.12 + (silt - 0.5) * 0.75 + (wash - 0.5) * 0.3 + (grain - 0.5) * 0.3
    return tone - crack * 0.5 + body * 0.3 - ring * 0.25


def wall_rows(size):
    """v of every row, 1 at the top, 0 at the bottom, at pixel centres."""
    return 1.0 - (np.arange(size) + 0.5) / size


def band(v, window, soft=0.01):
    low, high = window
    return smoothstep(low - soft, low, v) * (1.0 - smoothstep(high, high + soft, v))


def strata(size):
    v = wall_rows(size)[:, None]
    warp = fractal(size, 2, 2, 51, 2)
    position = v * cp.STRATA_LAYERS + (warp - 0.5) * 0.6
    layer = np.floor(position).astype(int) % cp.STRATA_LAYERS
    within = position - np.floor(position)
    layer_random = np.array([hash01(50, index) for index in range(cp.STRATA_LAYERS)])[layer]
    return layer_random, 1.0 - smoothstep(0.0, 0.12, within)


def wall_tone(size):
    v = wall_rows(size)[:, None]
    layer_random, seam = strata(size)
    macro = fractal(size, 3, 3, 52, 3)
    streak = periodic_noise(size, 6, 120, 56)
    grain = fractal(size, 40, 40, 53, 2)
    foot = band(v, cp.CRACK_BAND) + band(v, cp.VALLEY_BAND)
    body, ring = pebbles(size, 48, 54, 0.45)
    tone = 0.6 + (layer_random - 0.5) * 1.3 + (macro - 0.5) * 0.35 + (grain - 0.5) * 0.3 + (streak - 0.5) * 0.25
    return tone - seam * 0.3 + foot * (body * 0.35 - ring * 0.3)


def rim_mask(size):
    """Worn lit rim band: 1 where the lip colour fully replaces the strata."""
    v = wall_rows(size)[:, None]
    worn = 0.75 + 0.25 * periodic_noise(size, 10, 2, 55)
    return band(v, cp.RIM_BAND) * worn
