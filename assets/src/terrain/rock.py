"""Rock family: layered bedrock, broken scree, and the shared pit normal height (art bible 5.3, 5.1).

Strata run along u (horizontal bands), so bands stack in v; the layer index wraps so the seam stays continuous.
"""

from tiling import Surface

STRATA_LAYERS = 20


JOINTS_PER_REPEAT = 3
JOINT_WIDTH = 0.025
JOINT_LAYER_SHARE = 0.45


def strata(g):
    _, v = g.uv()
    warp = g.noise(3, 2, 21, detail=3.0)
    position = g.add(g.mul(v, STRATA_LAYERS), g.mul(g.sub(warp, 0.5), 3.0))
    layer = g.math("FLOORED_MODULO", g.math("FLOOR", position), float(STRATA_LAYERS))
    return layer, g.fract(position)


def joint_set(g, layer, within):
    """Near-vertical joints that stop at the bedding planes; each layer has its own spacing offset and may have none."""
    u, _ = g.uv()
    sway = g.sub(g.noise(2, 6, 37, detail=1.0), 0.5)
    offset = g.hash_of(g.add(layer, 100.0))
    present = g.smoothstep(1.0 - JOINT_LAYER_SHARE - 0.02, 1.0 - JOINT_LAYER_SHARE, g.hash_of(g.add(layer, 200.0)))
    phase = g.fract(g.add(g.mul(u, JOINTS_PER_REPEAT), g.add(offset, g.mul(sway, 0.2))))
    distance = g.math("MINIMUM", phase, g.sub(1.0, phase))
    line = g.sub(1.0, g.smoothstep(0.0, JOINT_WIDTH, distance))
    inside = g.mul(g.smoothstep(0.03, 0.08, within), g.sub(1.0, g.smoothstep(0.92, 0.97, within)))
    return g.mul(g.mul(line, present), inside)


def bedrock(g):
    layer, within = strata(g)
    layer_random = g.hash_of(layer)
    streak = g.noise(4, 70, 22, detail=1.0)
    frost = g.noise(150, 150, 23, detail=1.0)
    macro = g.noise(3, 3, 24, detail=3.0)
    joint = joint_set(g, layer, within)
    bedding = g.sub(1.0, g.smoothstep(0.0, 0.05, within))
    ledge = g.add(g.mul(layer_random, 0.6), g.mul(within, 0.25))
    height = g.add(g.add(ledge, g.mul(streak, 0.25)), g.mul(frost, 0.18))
    height = g.sub(height, g.mul(joint, 0.35))
    tone = g.add(0.46, g.mul(g.sub(layer_random, 0.5), 0.55))
    tone = g.add(tone, g.mul(g.sub(macro, 0.5), 0.6))
    tone = g.add(tone, g.mul(g.sub(streak, 0.5), 0.5))
    tone = g.add(tone, g.mul(g.sub(frost, 0.5), 0.35))
    tone = g.sub(tone, g.add(g.mul(joint, 0.22), g.mul(bedding, 0.12)))
    return Surface(tone, height, 0.006)


def scree(g):
    first, edge = g.cell_edge(9, 9, 26, 1.0, "CHEBYCHEV")
    shade = g.smoothstep(0.25, 0.75, g.math("ADD", first.outputs["Color"], 0.0))
    facet = g.facet_tilt(first, 0.9)
    gap = g.sub(1.0, g.smoothstep(0.0, 0.07, edge))
    top = g.smoothstep(0.0, 0.1, edge)
    gravel = g.voronoi(48, 48, 27, "F1", 1.0, "MANHATTAN").outputs["Distance"]
    gravel_height = g.mul(g.sub(1.0, g.smoothstep(0.0, 0.7, gravel)), 0.3)
    matrix = g.noise(90, 90, 40, detail=1.0)
    macro = g.noise(3, 3, 28, detail=3.0)
    rock = g.mul(top, g.add(g.add(0.55, g.mul(shade, 0.35)), facet))
    height = g.math("MAXIMUM", rock, g.add(gravel_height, g.mul(matrix, 0.15)))
    tone = g.add(0.56, g.mul(g.sub(shade, 0.5), 0.7))
    tone = g.add(tone, g.mul(facet, 0.9))
    tone = g.add(tone, g.mul(g.sub(macro, 0.5), 0.5))
    tone = g.add(tone, g.mul(g.sub(matrix, 0.5), 0.35))
    tone = g.sub(tone, g.mul(gap, 0.2))
    return Surface(tone, height, 0.02)


def pit_height(g):
    pits = g.voronoi(12, 12, 29, "F1", 1.0).outputs["Distance"]
    bowl = g.smoothstep(0.0, 0.55, pits)
    pores = g.noise(36, 36, 30, detail=2.0)
    return g.add(g.mul(bowl, 0.8), g.mul(pores, 0.25))


BUILDERS = {
    "rock-bedrock": bedrock,
    "rock-scree": scree,
}
