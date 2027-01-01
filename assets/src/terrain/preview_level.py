"""The mock level of the terrain preview sheets: a 24 by 24 tile patch inside a sand apron. Pure Python, no Blender.

Tiles are (x east, y north) in world tiles. A cell is a ground texture name, CHASM, or GLINT (its stage comes from glint_stage).
Boulders stand on bedrock tiles and seal the only entrance to the glint field.
"""

import os
from collections import deque

from chasm_assemble import CHASM

GLINT = "glint"
WORLD_SIZE = 128
PATCH_ORIGIN = (52, 52)
PATCH_SIZE = 24
GLINT_FIELD = (14, 16, 8, 6)
STAGE_BANDS = ("full", "medium", "thin", "spent")
ENTRANCE = (17, 14, 3, 1)
BOULDER_STATES = ("intact", "cracked", "intact")
DEMO_TILE = (200, 0)
SAND, DUNE, PACKED, PAN = "sand-open", "sand-dune", "sand-packed", "sand-pan"
BEDROCK, SCREE, SLAB = "rock-bedrock", "rock-scree", "slab"
GROUND_TEXTURES = (SAND, DUNE, PACKED, PAN, BEDROCK, SCREE, SLAB)
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..")
TEXTURE_DIR = os.path.join(ROOT, "public", "textures", "terrain")
PROP_DIR = os.path.join(ROOT, "public", "models", "world", "props")
CHASM_GLB = os.path.join(ROOT, "public", "models", "world", "terrain", "chasm.glb")
CLIP_JSON = os.path.join(PROP_DIR, "boulder-destruction-anim.json")
BOULDER_GLBS = {state: os.path.join(PROP_DIR, f"boulder-{state}.glb") for state in ("intact", "cracked", "destruction")}
GLINT_TEXTURES = ("glint", "glint-normal", *(f"glint-mask-{stage}" for stage in STAGE_BANDS))
CHASM_TEXTURES = ("chasm-floor", "chasm-wall", "chasm-depth")


def rect(cells, kind, left, bottom, width, height):
    for y in range(bottom, bottom + height):
        for x in range(left, left + width):
            cells[(x, y)] = kind


def ragged(x, y):
    """A per tile jitter in -0.5..0.5 for blob edges."""
    return ((x * 7919 + y * 104729 + x * y * 31) % 97) / 97.0 - 0.5


def blob(cells, kind, centre, radii, within=(PATCH_ORIGIN, PATCH_SIZE)):
    """An irregular patch, centre relative to the origin of `within`; tiles outside that square are left alone."""
    (cx, cy), (rx, ry) = centre, radii
    (ox, oy), size = within
    for y in range(max(oy, int(oy + cy - 1.6 * ry)), min(oy + size, int(oy + cy + 1.6 * ry) + 1)):
        for x in range(max(ox, int(ox + cx - 1.6 * rx)), min(ox + size, int(ox + cx + 1.6 * rx) + 1)):
            reach = ((x + 0.5 - ox - cx) / rx) ** 2 + ((y + 0.5 - oy - cy) / ry) ** 2
            if reach < 1.0 + 0.45 * ragged(x, y):
                cells[(x, y)] = kind


def scattered_scree(x, y):
    return (x * x + 3 * y * y + x * y) % 7 < 2


def rock_kind(x, y):
    return SCREE if scattered_scree(x, y) else BEDROCK


def rock_blob(cells, centre, radii):
    blob(cells, BEDROCK, centre, radii)
    ox, oy = PATCH_ORIGIN
    for tile, kind in list(cells.items()):
        if kind == BEDROCK and ox <= tile[0] < ox + PATCH_SIZE and oy <= tile[1] < oy + PATCH_SIZE:
            cells[tile] = rock_kind(*tile)


def sand_ground(cells):
    """Open sand with dune patches on a coarse grid; the whole world, the patch paints over it."""
    rect(cells, SAND, 0, 0, WORLD_SIZE, WORLD_SIZE)
    for block_y in range(WORLD_SIZE // 8):
        for block_x in range(WORLD_SIZE // 8):
            if (block_x * 5 + block_y * 3) % 4 == 0:
                blob(cells, DUNE, (block_x * 8 + 4, block_y * 8 + 4), (5.0, 3.4), ((0, 0), WORLD_SIZE))


def patch_ground(cells):
    ox, oy = PATCH_ORIGIN
    rect(cells, SAND, ox, oy, PATCH_SIZE, PATCH_SIZE)
    blob(cells, DUNE, (4, 3), (8, 4.5))
    blob(cells, DUNE, (22, 9), (3.5, 4))
    blob(cells, DUNE, (10, 16), (2, 1.5))
    blob(cells, PAN, (8, 11), (3.2, 1.7))
    blob(cells, PAN, (13.5, 1), (3.2, 1.4))
    blob(cells, PACKED, (18.5, 9), (2.8, 5.5))
    blob(cells, PACKED, (5, 12.5), (7.5, 1.8))


def patch_rock(cells):
    ox, oy = PATCH_ORIGIN
    rock_blob(cells, (4.5, 19), (7, 5.5))
    rock_blob(cells, (23, 3), (3.4, 4.2))
    rect(cells, BEDROCK, ox + 1, oy + 15, 8, 7)
    rect(cells, SLAB, ox + 2, oy + 16, 6, 5)
    for y in range(oy + 14, oy + 24):
        for x in range(ox + 12, ox + 24):
            cells[(x, y)] = rock_kind(x, y)
    rect(cells, BEDROCK, ox + 17, oy + 14, 3, 1)


def patch_glint(cells):
    left, bottom, width, height = GLINT_FIELD
    rect(cells, GLINT, PATCH_ORIGIN[0] + left, PATCH_ORIGIN[1] + bottom, width, height)


def patch_chasm(cells):
    ox, oy = PATCH_ORIGIN
    rect(cells, CHASM, ox + 1, oy + 9, 10, 1)
    rect(cells, CHASM, ox + 6, oy + 5, 1, 4)
    rect(cells, CHASM, ox + 13, oy + 2, 8, 5)
    rect(cells, CHASM, ox + 9, oy + 4, 4, 1)
    patch_crack_ring(cells)


def patch_crack_ring(cells):
    """A one tile crack around the glint field, open at the entrance where the boulders stand."""
    ox, oy = PATCH_ORIGIN
    rect(cells, CHASM, ox + 12, oy + 14, 5, 1)
    rect(cells, CHASM, ox + 20, oy + 14, 4, 1)
    rect(cells, CHASM, ox + 12, oy + 23, 12, 1)
    rect(cells, CHASM, ox + 12, oy + 15, 1, 8)
    rect(cells, CHASM, ox + 23, oy + 15, 1, 8)


def level_cells():
    cells = {}
    sand_ground(cells)
    patch_ground(cells)
    patch_rock(cells)
    patch_glint(cells)
    patch_chasm(cells)
    return cells


def boulders():
    """Boulder tiles and states across the glint field entrance."""
    left, bottom, width, _ = ENTRANCE
    return [((PATCH_ORIGIN[0] + left + i, PATCH_ORIGIN[1] + bottom), state) for i, state in enumerate(BOULDER_STATES[:width])]


def glint_stage(x):
    local = x - PATCH_ORIGIN[0] - GLINT_FIELD[0]
    return STAGE_BANDS[local * len(STAGE_BANDS) // GLINT_FIELD[2]]


def glint_tiles(cells):
    return sorted(tile for tile, kind in cells.items() if kind == GLINT)


def asset_paths():
    paths = [os.path.join(TEXTURE_DIR, f"{name}.png") for name in (*GROUND_TEXTURES, "pit-normal", *GLINT_TEXTURES, *CHASM_TEXTURES)]
    return paths + [CHASM_GLB, CLIP_JSON, *BOULDER_GLBS.values()]


def reachable_from_sand(cells, blocked):
    """Tiles an 8-way walker reaches from the patch's south-west corner without crossing chasm or a blocked tile."""
    start = PATCH_ORIGIN
    seen, queue = {start}, deque([start])
    while queue:
        x, y = queue.popleft()
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                tile = (x + dx, y + dy)
                if tile not in seen and tile in cells and cells[tile] != CHASM and tile not in blocked:
                    seen.add(tile)
                    queue.append(tile)
    return seen
