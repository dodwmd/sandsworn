"""Assemble chasm pieces on a tile map for the review renders. Pure Python.

Map rows run north to south; '~' is chasm, '.' sand, 'r' rock. Each chasm tile gets the piece its key selects (chasm_keys),
placed at the tile centre with the floor and depth UVs offset by the tile index modulo 4, as the renderer must do.
"""

from chasm_instance import piece_instance
from chasm_keys import classify, hash_variant, key_at
from chasm_shape import GROUND_REPEAT_TILES

SAND, ROCK, CHASM = ".", "r", "~"


class TileMap:
    def __init__(self, rows):
        self.height = len(rows)
        self.width = len(rows[0])
        self.cells = {(x, self.height - 1 - row): char for row, line in enumerate(rows) for x, char in enumerate(line)}

    def kind(self, x, y):
        return self.cells.get((x, y), SAND)

    def is_chasm(self, x, y):
        return self.kind(x, y) == CHASM

    def ground_kind(self, x, y):
        near = [self.kind(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
        return ROCK if ROCK in near or self.kind(x, y) == ROCK else SAND

    def chasm_tiles(self):
        return sorted(tile for tile, char in self.cells.items() if char == CHASM)


def placed_vertex(vertex, tile):
    x, y = tile
    local_u, local_v = vertex[3] * GROUND_REPEAT_TILES, vertex[4] * GROUND_REPEAT_TILES
    offset = ((x % 4) + local_u) / GROUND_REPEAT_TILES, ((y % 4) + local_v) / GROUND_REPEAT_TILES
    return (vertex[0] + x + 0.5, vertex[1] + y + 0.5, vertex[2], offset[0], offset[1], *vertex[5:])


def tile_triangles(tile_map, tile):
    key = key_at(tile_map.is_chasm, *tile)
    placement = classify(key)
    if placement.piece is None:
        raise ValueError(f"tile {tile} has an unsupported key ({placement.row}); the map author must avoid it")
    variant = hash_variant(placement.piece, *tile)
    mesh = piece_instance(placement.piece, variant, placement.rotation, placement.mirror)
    return [tuple(placed_vertex(v, tile) for v in triangle) for triangle in mesh], placement


def assemble(tile_map):
    """Every chasm tile's triangles, each tagged with the ground kind of its tile, plus the placement of every tile."""
    triangles, placements = [], {}
    for tile in tile_map.chasm_tiles():
        faces, placements[tile] = tile_triangles(tile_map, tile)
        ground = tile_map.ground_kind(*tile)
        triangles += [(face, ground) for face in faces]
    return triangles, placements
