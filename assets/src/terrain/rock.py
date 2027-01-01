"""Rock family: layered bedrock, broken scree, and the shared pit normal height (art bible 5.3, 5.1).

Strata run along u (horizontal), so planes stack in v; the layer index wraps so the seam stays continuous.
"""

from clasts import clast_field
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


CLAST_SEED = 71
MATRIX_TONE, CLAST_TONE = 0.7, 0.36
CONTACT_REACH_PX = 5.0


def scree(g):
    """Loose angular clasts of three sizes scattered on a paler sand and gravel matrix: separate stones, planar facets, a contact shadow at each foot."""
    field = clast_field(g.size, CLAST_SEED)
    signed, value, facet = (g.field(a) for a in (field.signed_px, field.value, field.tilt))
    cover = g.smoothstep(0.0, 1.5, signed)
    crown = g.smoothstep(0.0, 5.0, signed)
    foot = g.mul(g.sub(1.0, cover), g.smoothstep(-CONTACT_REACH_PX, 0.0, signed))
    gravel = g.noise(90, 90, 40, detail=1.0)
    macro = g.noise(3, 3, 28, detail=3.0)
    matrix_height = g.mul(gravel, 0.25)
    clast_height = g.add(g.add(0.55, g.mul(value, 0.3)), g.add(g.mul(crown, 0.25), facet))
    height = g.lerp(matrix_height, clast_height, cover)
    clast_tone = g.add(CLAST_TONE, g.add(g.mul(g.sub(value, 0.5), 0.4), g.mul(facet, 1.1)))
    tone = g.lerp(g.add(MATRIX_TONE, g.mul(g.sub(gravel, 0.5), 0.4)), clast_tone, cover)
    tone = g.add(tone, g.mul(g.sub(macro, 0.5), 0.3))
    tone = g.sub(tone, g.mul(foot, 0.4))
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
