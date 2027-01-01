"""Place a chasm node the way the game must. Pure Python.

A node is rotated in quarter turns counter-clockwise seen from above (+angle about glTF +Y) about the tile centre, then moved to
the tile. Mirrored placements use the mirrored nodes, so no negative scale and no winding flip exist. The GLB has no ground coordinate:
ground, floor and depth sampling come from the world position, divided by 4 tiles (ground_uv).
"""

from functools import lru_cache

from chasm_pieces import build_piece_mesh
from chasm_shape import GROUND_REPEAT_TILES


def turned(x, y, quarter_turns):
    for _ in range(quarter_turns % 4):
        x, y = -y, x
    return x, y


def ground_uv(x, y):
    """Sampling coordinates of the ground, floor and depth maps at a world point (x east, y north, in tiles); the sampler wraps."""
    return x / GROUND_REPEAT_TILES, y / GROUND_REPEAT_TILES


def placed_vertex(vertex, rotation, tile):
    x, y = turned(vertex[0], vertex[1], rotation)
    world_x, world_y = x + tile[0] + 0.5, y + tile[1] + 0.5
    return (world_x, world_y, vertex[2], *ground_uv(world_x, world_y), *vertex[5:])


def authored_vertex(vertex, rotation, tile):
    """What a loader that kept an authored ground coordinate would do: the position moves, the coordinate stays. A synthetic negative case, not a real loader."""
    x, y = turned(vertex[0], vertex[1], rotation)
    return (x + tile[0] + 0.5, y + tile[1] + 0.5, *vertex[2:])


def placed_triangles(triangles, rotation, tile, place=placed_vertex):
    return [tuple(place(v, rotation, tile) for v in triangle) for triangle in triangles]


@lru_cache(maxsize=None)
def piece_instance(name, variant, rotation, mirror):
    """A piece turned about its own centre, for edge profiles; the mirrored node is the mirrored piece."""
    return tuple(tuple((*turned(v[0], v[1], rotation), *v[2:]) for v in triangle) for triangle in build_piece_mesh(name, variant, mirror))
