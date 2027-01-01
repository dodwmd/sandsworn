"""Sand family: open ripples, dune ripples, packed cracked sand and dust pan (art bible 5.2).

Crests run along v (north to south) so they are perpendicular to the west wind; ripples are a function of u.
At 4 tiles per repeat, 27 cycles is 0.148 tile (open) and 8 cycles is 0.5 tile (dune).
"""

from salt_pan import plate_field
from tiling import Surface


def ripple_phase(g, cycles, seed, wobble):
    u, _ = g.uv()
    warp = g.noise(3, 5, seed, detail=3.0)
    return g.fract(g.add(g.mul(u, cycles), g.mul(g.sub(warp, 0.5), wobble)))


def ripple_strength(g, seed):
    return g.lerp(0.15, 1.0, g.smoothstep(0.3, 0.7, g.noise(4, 3, seed + 1, detail=1.0)))


def ripple_height(g, cycles, crest, seed, wobble):
    phase = ripple_phase(g, cycles, seed, wobble)
    sharp = g.profile(phase, [(0.0, 0.0), (crest, 1.0), (1.0, 0.0)])
    return g.mul(g.smoothstep(0.0, 1.0, sharp), ripple_strength(g, seed))


def grain(g, seed):
    return g.noise(190, 190, seed, detail=0.0)


def open_sand(g):
    ripples = ripple_height(g, 27, 0.62, 1, 2.4)
    fine = grain(g, 2)
    macro = g.noise(3, 3, 3, detail=3.0)
    height = g.add(g.mul(ripples, 0.9), g.mul(fine, 0.12))
    tone = g.add(0.5, g.mul(g.sub(macro, 0.5), 0.9))
    tone = g.add(tone, g.mul(g.sub(ripples, 0.4), 0.3))
    tone = g.add(tone, g.mul(g.sub(fine, 0.5), 0.35))
    return Surface(tone, height, 0.0055)


DUNE_CREST_AT = 0.62
LEE_SHADOW_END = 0.97


def lee_shadow(g, phase, strength):
    """Steep face east of the crest plus the shadow it throws: dark just past the crest, recovering before the next windward slope."""
    past_crest = g.smoothstep(DUNE_CREST_AT - 0.02, DUNE_CREST_AT + 0.08, phase)
    recovery = g.sub(1.0, g.smoothstep(0.84, LEE_SHADOW_END, phase))
    return g.mul(g.mul(past_crest, recovery), strength)


def dune_sand(g):
    phase = ripple_phase(g, 8, 4, 1.1)
    strength = ripple_strength(g, 4)
    sharp = g.profile(phase, [(0.0, 0.0), (DUNE_CREST_AT, 1.0), (0.84, 0.08), (1.0, 0.0)])
    dune = g.mul(g.smoothstep(0.0, 1.0, sharp), strength)
    shadow = lee_shadow(g, phase, g.lerp(0.55, 1.0, strength))
    fine_ripples = ripple_height(g, 27, 0.62, 5, 2.4)
    fine = grain(g, 6)
    macro = g.noise(2, 2, 7, detail=3.0)
    height = g.add(g.add(dune, g.mul(fine_ripples, 0.1)), g.mul(fine, 0.05))
    tone = g.add(0.55, g.mul(g.sub(macro, 0.5), 0.5))
    tone = g.add(tone, g.mul(g.sub(dune, 0.45), 0.35))
    tone = g.sub(tone, g.mul(shadow, 0.7))
    tone = g.add(tone, g.mul(g.sub(fine, 0.5), 0.3))
    return Surface(tone, height, 0.008)


def packed_sand(g):
    """Wind-scoured crust: meandering hairline fissures along scour contours, drifted patches and scattered pebbles, no polygon mesh."""
    contour = g.noise(4, 4, 8, detail=3.0, roughness=0.6)
    broken = g.smoothstep(0.42, 0.52, g.noise(5, 5, 15, detail=2.0))
    level = g.fract(g.mul(contour, 7.0))
    distance = g.math("MINIMUM", level, g.sub(1.0, level))
    fissure = g.mul(g.sub(1.0, g.smoothstep(0.0, 0.05, distance)), broken)
    scour = g.noise(2, 60, 18, detail=1.0)
    pebbles = g.voronoi(34, 34, 19, "F1", 1.0).outputs["Distance"]
    pebble = g.mul(g.sub(1.0, g.smoothstep(0.05, 0.16, pebbles)), g.smoothstep(0.62, 0.7, g.noise(9, 9, 20, detail=1.0)))
    fine = grain(g, 9)
    drift = g.noise(3, 3, 10, detail=4.0)
    crust = g.noise(60, 60, 17, detail=2.0)
    height = g.add(g.mul(drift, 0.4), g.add(g.mul(crust, 0.25), g.mul(scour, 0.25)))
    height = g.add(g.mul(height, 0.3), g.sub(g.mul(pebble, 0.35), g.mul(fissure, 0.3)))
    tone = g.add(0.5, g.mul(g.sub(contour, 0.5), 0.5))
    tone = g.add(tone, g.mul(g.sub(drift, 0.5), 0.85))
    tone = g.add(tone, g.mul(g.sub(scour, 0.5), 0.35))
    tone = g.sub(tone, g.add(g.mul(fissure, 0.22), g.mul(pebble, 0.18)))
    tone = g.add(tone, g.add(g.mul(g.sub(fine, 0.5), 0.6), g.mul(g.sub(crust, 0.5), 0.4)))
    return Surface(tone, height, 0.004)


PAN_PLATES_PER_REPEAT = 3
PAN_JITTER = 0.8
HAIRLINE_PX, OPEN_CRACK_PX = 1.4, 3.2


def dust_pan(g):
    """Dried clay: a few broad crowned plates, hairline shrinkage cracks that are open only in short stretches, a soft dust film."""
    plates = plate_field(g.size, PAN_PLATES_PER_REPEAT, 611, PAN_JITTER)
    edge = g.field(plates.edge_px)
    plate_tone = g.field(plates.plate)
    open_stretch = g.smoothstep(0.5, 0.62, g.noise(2, 2, 12, detail=1.0))
    hairline = g.mul(g.sub(1.0, g.smoothstep(0.0, HAIRLINE_PX, edge)), g.smoothstep(0.5, 0.58, g.noise(4, 4, 35, detail=1.0)))
    opened = g.mul(g.sub(1.0, g.smoothstep(0.0, OPEN_CRACK_PX, edge)), open_stretch)
    fine = g.noise(70, 70, 13, detail=2.0)
    dust = g.noise(8, 8, 32, detail=4.0)
    macro = g.noise(2, 2, 14, detail=3.0)
    crown = g.smoothstep(0.0, 60.0, edge)
    height = g.sub(g.add(g.mul(crown, 0.5), g.add(g.mul(fine, 0.12), g.mul(dust, 0.2))), g.add(g.mul(hairline, 0.5), g.mul(opened, 1.2)))
    tone = g.add(0.6, g.mul(g.sub(plate_tone, 0.5), 0.12))
    tone = g.add(tone, g.add(g.mul(g.sub(macro, 0.5), 0.5), g.mul(g.sub(dust, 0.5), 0.5)))
    tone = g.sub(tone, g.add(g.mul(hairline, 0.14), g.mul(opened, 0.3)))
    tone = g.add(tone, g.mul(g.sub(fine, 0.5), 0.3))
    return Surface(tone, height, 0.004)


BUILDERS = {
    "sand-open": open_sand,
    "sand-dune": dune_sand,
    "sand-packed": packed_sand,
    "sand-pan": dust_pan,
}
