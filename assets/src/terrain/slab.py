"""Cast concrete slab, 2 by 2 tiles per repeat: board marks, tie-bolt holes, honeycomb voids, joints on tile lines (art bible 4.2).

u and v run 0..1 over two tiles, so tile lines sit at multiples of 0.5. Distances below are in tiles.
"""

from tiling import Surface

TILES_PER_REPEAT = 2
BOARDS = 16
JOINT_HALF_WIDTH = 0.0075
CHAMFER = 0.04
TIE_SPACING_TILES = 0.5
TIE_RADIUS = 0.02


def line_distance(g, axis):
    within = g.fract(g.mul(axis, TILES_PER_REPEAT))
    return g.math("MINIMUM", within, g.sub(1.0, within))


def joints(g):
    u, v = g.uv()
    nearest = g.math("MINIMUM", line_distance(g, u), line_distance(g, v))
    dark = g.sub(1.0, g.smoothstep(JOINT_HALF_WIDTH * 0.7, JOINT_HALF_WIDTH * 1.4, nearest))
    chamfer = g.smoothstep(JOINT_HALF_WIDTH, JOINT_HALF_WIDTH + CHAMFER, nearest)
    return dark, chamfer


def board_marks(g):
    u, v = g.uv()
    board = g.math("FLOOR", g.mul(v, BOARDS))
    board_random = g.hash_of(g.math("FLOORED_MODULO", board, float(BOARDS)))
    seam_row = g.fract(g.mul(v, BOARDS))
    seam = g.sub(1.0, g.smoothstep(0.0, 0.07, g.math("MINIMUM", seam_row, g.sub(1.0, seam_row))))
    butt_phase = g.fract(g.add(g.mul(u, 4.0), g.mul(board_random, 4.0)))
    butt_distance = g.math("MINIMUM", butt_phase, g.sub(1.0, butt_phase))
    butt = g.mul(g.sub(1.0, g.smoothstep(0.0, 0.01, butt_distance)), g.smoothstep(0.55, 0.6, board_random))
    grain = g.noise(3, 95, 31, detail=4.0, roughness=0.6)
    return board_random, g.math("MAXIMUM", g.mul(seam, 0.7), g.mul(butt, 0.4)), grain


def tie_holes(g):
    u, v = g.uv()
    cells = TILES_PER_REPEAT / TIE_SPACING_TILES
    offset_u = g.sub(g.fract(g.mul(u, cells)), 0.5)
    offset_v = g.sub(g.fract(g.mul(v, cells)), 0.5)
    distance = g.math("SQRT", g.add(g.mul(offset_u, offset_u), g.mul(offset_v, offset_v)))
    radius_tiles = g.mul(distance, TIE_SPACING_TILES)
    return g.sub(1.0, g.smoothstep(TIE_RADIUS * 0.7, TIE_RADIUS * 1.1, radius_tiles))


def honeycomb(g):
    pits = g.voronoi(70, 70, 32, "F1", 1.0).outputs["Distance"]
    pocket = g.sub(1.0, g.smoothstep(0.0, 0.16, pits))
    region = g.smoothstep(0.64, 0.72, g.noise(7, 7, 33, detail=2.0))
    return g.mul(pocket, region)


def slab(g):
    dark_joint, chamfer = joints(g)
    board_random, board_edge, grain = board_marks(g)
    holes = tie_holes(g)
    voids = honeycomb(g)
    mottle = g.noise(6, 6, 34, detail=4.0)
    fine = g.noise(210, 210, 35, detail=0.0)
    stain = g.noise(36, 3, 36, detail=2.0)
    height = g.add(g.mul(chamfer, 0.45), g.add(g.mul(grain, 0.14), g.mul(g.sub(1.0, board_edge), 0.12)))
    height = g.sub(g.add(height, g.mul(board_random, 0.05)), g.add(g.mul(holes, 0.6), g.mul(voids, 0.3)))
    tone = g.add(0.5, g.mul(g.sub(mottle, 0.5), 0.55))
    tone = g.add(tone, g.mul(g.sub(board_random, 0.5), 0.16))
    tone = g.add(tone, g.mul(g.sub(grain, 0.5), 0.3))
    tone = g.add(tone, g.mul(g.sub(fine, 0.5), 0.18))
    tone = g.sub(tone, g.mul(g.sub(stain, 0.45), 0.35))
    tone = g.sub(tone, g.mul(board_edge, 0.1))
    tone = g.sub(tone, g.mul(g.math("MAXIMUM", holes, voids), 0.4))
    tone = g.sub(tone, g.mul(dark_joint, 1.4))
    return Surface(tone, height, 0.012)


BUILDERS = {"slab": slab}
