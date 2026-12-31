"""Rock family: layered bedrock, broken scree, and the shared pit normal height (art bible 5.3, 5.1).

Strata run along u (horizontal bands), so bands stack in v; the layer index wraps so the seam stays continuous.
"""

from tiling import Surface

STRATA_LAYERS = 20


def strata(g):
    _, v = g.uv()
    warp = g.noise(3, 2, 21, detail=3.0)
    position = g.add(g.mul(v, STRATA_LAYERS), g.mul(g.sub(warp, 0.5), 3.0))
    layer = g.math("FLOORED_MODULO", g.math("FLOOR", position), float(STRATA_LAYERS))
    return g.hash_of(layer), g.fract(position)


def bedrock(g):
    layer_random, within = strata(g)
    streak = g.noise(4, 70, 22, detail=1.0)
    frost = g.noise(150, 150, 23, detail=1.0)
    macro = g.noise(3, 3, 24, detail=3.0)
    _, joint_edge = g.cell_edge(5, 3, 25, 0.8)
    joint = g.sub(1.0, g.smoothstep(0.0, 0.03, joint_edge))
    ledge = g.add(g.mul(layer_random, 0.6), g.mul(within, 0.25))
    height = g.add(g.add(ledge, g.mul(streak, 0.25)), g.mul(frost, 0.18))
    height = g.sub(height, g.mul(joint, 0.5))
    tone = g.add(0.46, g.mul(g.sub(layer_random, 0.5), 0.55))
    tone = g.add(tone, g.mul(g.sub(macro, 0.5), 0.6))
    tone = g.add(tone, g.mul(g.sub(streak, 0.5), 0.5))
    tone = g.add(tone, g.mul(g.sub(frost, 0.5), 0.35))
    tone = g.sub(tone, g.mul(joint, 0.28))
    return Surface(tone, height, 0.006)


def scree(g):
    first, edge = g.cell_edge(12, 12, 26, 0.92)
    cell_random = g.math("ADD", first.outputs["Color"], 0.0)
    gap = g.sub(1.0, g.smoothstep(0.0, 0.09, edge))
    dome = g.smoothstep(0.0, 0.32, edge)
    pebbles = g.voronoi(46, 46, 27, "F1", 0.9).outputs["Distance"]
    pebble_dome = g.mul(g.sub(1.0, g.smoothstep(0.0, 0.5, pebbles)), 0.45)
    macro = g.noise(3, 3, 28, detail=3.0)
    rock = g.mul(dome, g.lerp(0.6, 1.0, cell_random))
    height = g.math("MAXIMUM", rock, pebble_dome)
    tone = g.add(0.56, g.mul(g.sub(cell_random, 0.5), 0.8))
    tone = g.add(tone, g.mul(g.sub(height, 0.5), 0.45))
    tone = g.add(tone, g.mul(g.sub(macro, 0.5), 0.5))
    tone = g.sub(tone, g.mul(gap, 0.35))
    return Surface(tone, height, 0.016)


def pit_height(g):
    pits = g.voronoi(12, 12, 29, "F1", 1.0).outputs["Distance"]
    bowl = g.smoothstep(0.0, 0.55, pits)
    pores = g.noise(36, 36, 30, detail=2.0)
    return g.add(g.mul(bowl, 0.8), g.mul(pores, 0.25))


BUILDERS = {
    "rock-bedrock": bedrock,
    "rock-scree": scree,
}
