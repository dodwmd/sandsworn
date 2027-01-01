"""Rock family: layered bedrock, broken scree, and the shared pit normal height (art bible 5.3, 5.1).

Strata run along u (horizontal), so planes stack in v; the layer index wraps so the seam stays continuous.
"""

import numpy as np

from salt_pan import plate_field
from tiling import Surface

BED_LAYERS = 22
LAMINAE_PER_BED = 5
THICKNESS_WARP = 0.06
WANDER_BEDS = 1.3


def bedding_position(g):
    """Bed coordinate: v stretched by a slow noise of v itself (uneven thickness), bent along u so beds wander and pinch."""
    _, v = g.uv()
    thickness = g.noise(1, 7, 21, detail=1.0)
    wander = g.noise(3, 3, 31, detail=3.0)
    stretched = g.add(v, g.mul(g.sub(thickness, 0.5), THICKNESS_WARP))
    return g.add(g.mul(stretched, BED_LAYERS), g.mul(g.sub(wander, 0.5), 2.0 * WANDER_BEDS))


def strata(g):
    position = bedding_position(g)
    layer = g.math("FLOORED_MODULO", g.math("FLOOR", position), float(BED_LAYERS))
    return layer, g.fract(position), position


def laminae(g, position, layer):
    fine = g.mul(position, LAMINAE_PER_BED)
    lamina = g.math("FLOOR", fine)
    faint = g.smoothstep(0.35, 0.4, g.hash_of(g.add(lamina, g.mul(layer, 7.0))))
    line = g.sub(1.0, g.smoothstep(0.0, 0.16, g.fract(fine)))
    return g.mul(line, faint), g.hash_of(g.add(lamina, 500.0))


def bedrock(g):
    layer, within, position = strata(g)
    layer_random = g.hash_of(layer)
    ledge_present = g.smoothstep(0.4, 0.45, g.hash_of(g.add(layer, 300.0)))
    lamina_line, lamina_random = laminae(g, position, layer)
    streak = g.noise(6, 40, 22, detail=1.0)
    frost = g.noise(150, 150, 23, detail=1.0)
    macro = g.noise(3, 3, 24, detail=3.0)
    ledge = g.mul(g.sub(1.0, g.smoothstep(0.0, 0.22, within)), ledge_present)
    height = g.add(g.add(g.mul(layer_random, 0.45), g.mul(within, 0.2)), g.mul(streak, 0.12))
    height = g.add(g.sub(height, g.mul(ledge, 0.3)), g.mul(frost, 0.12))
    height = g.sub(height, g.mul(lamina_line, 0.05))
    tone = g.add(0.46, g.mul(g.sub(layer_random, 0.5), 0.34))
    tone = g.add(tone, g.mul(g.sub(lamina_random, 0.5), 0.1))
    tone = g.add(tone, g.mul(g.sub(macro, 0.5), 0.5))
    tone = g.add(tone, g.mul(g.sub(streak, 0.5), 0.3))
    tone = g.add(tone, g.mul(g.sub(frost, 0.5), 0.3))
    tone = g.sub(tone, g.add(g.mul(ledge, 0.1), g.mul(lamina_line, 0.09)))
    return Surface(tone, height, 0.004)


CLAST_CELLS = (6, 16)
CLAST_SEEDS = (71, 72)
CLAST_JITTER = 0.95
FACET_STRENGTH = 0.8


def clast_layer(size, cells, seed):
    """Edge distance (px), rock value and planar facet tilt of each angular clast: the tilt is the offset from the clast point along a direction drawn from its value."""
    field = plate_field(size, cells, seed, CLAST_JITTER)
    angle = field.plate * 2.0 * np.pi * 7.0
    tilt = (field.offset_east * np.cos(angle) + field.offset_north * np.sin(angle)) * cells * FACET_STRENGTH
    return field.edge_px, field.plate, tilt


def clast_fields(g):
    """Blend the coarse and the fine clast layers by a slow noise, so boulders-and-rubble areas differ in clast size."""
    rubble = g.smoothstep(0.42, 0.58, g.noise(3, 3, 73, detail=2.0))
    coarse, fine = (clast_layer(g.size, cells, seed) for cells, seed in zip(CLAST_CELLS, CLAST_SEEDS, strict=True))
    return tuple(g.lerp(g.field(a), g.field(b), rubble) for a, b in zip(coarse, fine, strict=True))


def scree(g):
    """Angular loose clasts of uneven size, lit by per-clast facets, in a paler sand-filled matrix; the gap is a thin shadow, not a dark cell wall."""
    edge, rock_value, facet = clast_fields(g)
    gap = g.sub(1.0, g.smoothstep(0.0, 2.4, edge))
    top = g.smoothstep(0.0, 3.0, edge)
    matrix = g.noise(90, 90, 40, detail=1.0)
    macro = g.noise(3, 3, 28, detail=3.0)
    height = g.add(g.add(g.mul(top, g.add(0.5, g.mul(rock_value, 0.3))), facet), g.mul(matrix, 0.1))
    tone = g.add(0.55, g.mul(g.sub(rock_value, 0.5), 0.3))
    tone = g.add(tone, g.mul(facet, 0.7))
    tone = g.add(tone, g.mul(g.sub(macro, 0.5), 0.35))
    tone = g.add(tone, g.mul(g.sub(matrix, 0.5), 0.3))
    tone = g.sub(tone, g.mul(gap, 0.42))
    return Surface(tone, height, 0.012)


def pit_height(g):
    pits = g.voronoi(12, 12, 29, "F1", 1.0).outputs["Distance"]
    bowl = g.smoothstep(0.0, 0.55, pits)
    pores = g.noise(36, 36, 30, detail=2.0)
    return g.add(g.mul(bowl, 0.8), g.mul(pores, 0.25))


BUILDERS = {
    "rock-bedrock": bedrock,
    "rock-scree": scree,
}
