"""Assemble chasm pieces on a tile map for the review renders and checks. Pure Python.

Map rows run north to south; '~' is chasm, '.' sand, 'r' rock. Each chasm tile gets the GLB node its key selects (chasm_keys),
rotated and moved exactly as the game must (chasm_instance); floor and depth sampling come from the world position.
"""

import math

import chasm_glb
from chasm_instance import placed_triangles, placed_vertex
from chasm_keys import classify, hash_variant, key_at
from chasm_pieces import node_name

SAND, ROCK, CHASM = ".", "r", "~"
NEIGHBOURS = ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (-1, -1), (1, -1))


class TileMap:
    def __init__(self, rows):
        self.height = len(rows)
        self.width = len(rows[0])
        self.cells = {(x, self.height - 1 - row): char for row, line in enumerate(rows) for x, char in enumerate(line)}

    def kind(self, x, y):
        return self.cells.get((x, y), SAND)

    def is_chasm(self, x, y):
        return self.kind(x, y) == CHASM

    def ground_kind_at(self, x, y):
        """Placeholder for the 3.6 splat: the kind of the nearest non-chasm neighbour tile of the tile holding the point, sides before diagonals."""
        tile_x, tile_y = math.floor(x), math.floor(y)
        around = [(dx, dy) for dx, dy in NEIGHBOURS if not self.is_chasm(tile_x + dx, tile_y + dy)]
        if not around:
            return SAND
        dx, dy = min(around, key=lambda offset: (x - tile_x - 0.5 - offset[0]) ** 2 + (y - tile_y - 0.5 - offset[1]) ** 2)
        return self.kind(tile_x + dx, tile_y + dy)

    def chasm_tiles(self):
        return sorted(tile for tile, char in self.cells.items() if char == CHASM)


def glb_nodes(path):
    """Node name to triangles in game axes, read back from the GLB."""
    _, meshes = chasm_glb.read_glb(path)
    return {name: chasm_glb.mesh_to_triangles(mesh) for name, mesh in meshes.items()}


def centroid(face):
    return sum(v[0] for v in face) / 3.0, sum(v[1] for v in face) / 3.0


def tile_triangles(tile_map, tile, nodes, place):
    placement = classify(key_at(tile_map.is_chasm, *tile))
    if placement.piece is None:
        raise ValueError(f"tile {tile} has an unsupported key ({placement.row}); the map author must avoid it")
    node = nodes[node_name(placement.piece, hash_variant(placement.piece, *tile), placement.mirror)]
    return placed_triangles(node, placement.rotation, tile, place), placement


def assemble(tile_map, nodes, place=placed_vertex):
    """Every chasm tile's triangles, each tagged with the ground kind at its centroid, plus the placement of every tile."""
    triangles, placements = [], {}
    for tile in tile_map.chasm_tiles():
        faces, placements[tile] = tile_triangles(tile_map, tile, nodes, place)
        triangles += [(face, tile_map.ground_kind_at(*centroid(face))) for face in faces]
    return triangles, placements
