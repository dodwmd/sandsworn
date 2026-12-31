"""Sand family: open ripples, dune ripples, packed cracked sand and dust pan (art bible 5.2).

Crests run along v (north to south) so they are perpendicular to the west wind; ripples are a function of u.
At 4 tiles per repeat, 27 cycles is 0.148 tile (open) and 8 cycles is 0.5 tile (dune).
"""

from tiling import Surface


def ripple_height(g, cycles, crest, seed, wobble):
    u, _ = g.uv()
    warp = g.noise(3, 5, seed, detail=3.0)
    phase = g.add(g.mul(u, cycles), g.mul(g.sub(warp, 0.5), wobble))
    sharp = g.profile(g.fract(phase), [(0.0, 0.0), (crest, 1.0), (1.0, 0.0)])
    strength = g.lerp(0.15, 1.0, g.smoothstep(0.3, 0.7, g.noise(4, 3, seed + 1, detail=1.0)))
    return g.mul(g.smoothstep(0.0, 1.0, sharp), strength)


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


def dune_sand(g):
    dune = ripple_height(g, 8, 0.74, 4, 1.1)
    fine_ripples = ripple_height(g, 27, 0.62, 5, 2.4)
    fine = grain(g, 6)
    macro = g.noise(2, 2, 7, detail=3.0)
    height = g.add(g.add(dune, g.mul(fine_ripples, 0.1)), g.mul(fine, 0.05))
    tone = g.add(0.5, g.mul(g.sub(macro, 0.5), 0.9))
    tone = g.add(tone, g.mul(g.sub(dune, 0.45), 0.3))
    tone = g.add(tone, g.mul(g.sub(fine, 0.5), 0.3))
    return Surface(tone, height, 0.014)


def packed_sand(g):
    first, edge = g.cell_edge(5, 5, 8, 0.95)
    broken = g.smoothstep(0.42, 0.58, g.noise(6, 6, 15, detail=2.0))
    width = g.lerp(0.012, 0.03, g.noise(30, 30, 16, detail=1.0))
    crack = g.mul(g.sub(1.0, g.smoothstep(0.0, width, edge)), broken)
    lip = g.mul(g.sub(g.smoothstep(0.0, 0.03, edge), g.smoothstep(0.03, 0.09, edge)), g.mul(broken, 0.5))
    plate_tone = g.math("ADD", first.outputs["Color"], 0.0)
    fine = grain(g, 9)
    drift = g.noise(3, 3, 10, detail=4.0)
    crust = g.noise(60, 60, 17, detail=2.0)
    height = g.add(g.mul(drift, 0.5), g.add(g.mul(crust, 0.3), g.mul(fine, 0.2)))
    height = g.add(g.mul(height, 0.25), g.sub(g.mul(lip, 0.8), g.mul(crack, 0.5)))
    tone = g.add(0.5, g.mul(g.sub(plate_tone, 0.5), 0.35))
    tone = g.add(tone, g.mul(g.sub(drift, 0.5), 0.9))
    tone = g.sub(tone, g.mul(crack, 0.3))
    tone = g.add(tone, g.add(g.mul(g.sub(fine, 0.5), 0.6), g.mul(g.sub(crust, 0.5), 0.4)))
    return Surface(tone, height, 0.004)


def dust_pan(g):
    first, edge = g.cell_edge(7, 7, 11, 0.9)
    _, small_edge = g.cell_edge(15, 15, 12, 0.9)
    crack = g.sub(1.0, g.smoothstep(0.0, 0.035, edge))
    hairline = g.mul(g.sub(1.0, g.smoothstep(0.0, 0.03, small_edge)), 0.55)
    curl = g.mul(g.sub(1.0, g.smoothstep(0.03, 0.2, edge)), 0.16)
    plate_tone = g.math("ADD", first.outputs["Color"], 0.0)
    fine = g.noise(70, 70, 13, detail=2.0)
    macro = g.noise(2, 2, 14, detail=3.0)
    height = g.add(g.sub(g.smoothstep(0.0, 0.1, edge), crack), g.add(curl, g.mul(fine, 0.2)))
    tone = g.add(0.63, g.mul(g.sub(plate_tone, 0.5), 0.3))
    tone = g.add(tone, g.mul(g.sub(macro, 0.5), 0.45))
    tone = g.sub(tone, g.mul(g.math("MAXIMUM", crack, hairline), 0.2))
    tone = g.add(tone, g.mul(g.sub(fine, 0.5), 0.3))
    return Surface(tone, height, 0.006)


BUILDERS = {
    "sand-open": open_sand,
    "sand-dune": dune_sand,
    "sand-packed": packed_sand,
    "sand-pan": dust_pan,
}
