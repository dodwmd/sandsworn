"""Place a chasm piece: mirror in x, then rotate in quarter turns counter-clockwise, as the key table of 1b.5 says. Pure Python."""

from functools import lru_cache

from chasm_pieces import build_piece_mesh
from chasm_shape import GROUND_REPEAT_TILES, HALF


def turned(x, y, quarter_turns):
    for _ in range(quarter_turns % 4):
        x, y = -y, x
    return x, y


def moved_vertex(vertex, rotation, mirror):
    x, y, z = vertex[:3]
    x, y = turned(-x if mirror else x, y, rotation)
    return (x, y, z, (x + HALF) / GROUND_REPEAT_TILES, (y + HALF) / GROUND_REPEAT_TILES, *vertex[5:])


def moved_triangle(triangle, rotation, mirror):
    a, b, c = (moved_vertex(v, rotation, mirror) for v in triangle)
    return (a, c, b) if mirror else (a, b, c)


@lru_cache(maxsize=None)
def piece_instance(name, variant, rotation, mirror):
    return tuple(moved_triangle(t, rotation, mirror) for t in build_piece_mesh(name, variant))
