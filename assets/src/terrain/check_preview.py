"""Checks of the preview level: plain python, no Blender.

python3 assets/src/terrain/check_preview.py [--selftest]

The level uses only committed assets (every path exists), every ground family, all four glint stages, a crack and a valley
that assemble from the GLB nodes, and boulders that seal the only way into the glint field. --selftest breaks copies of the
level on purpose (a missing boulder, a missing file, an unsealed ring, a glint or slab tile beside the chasm, a chasm placed with the
wrong rotation) and requires the check to fail. Placement is checked on the preview map itself: the top surface of every two
chasm tiles that share an edge must meet along it (openings and shoulders), so a piece turned wrongly shows as a break.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import chasm_assemble
import chasm_gate
import chasm_instance
import preview_level as level

ROCK_KINDS = (level.BEDROCK, level.SCREE)
EDGE_SAMPLES = 20


def missing_assets(paths):
    return [f"missing asset {path}" for path in paths if not os.path.isfile(path)]


def patch_kinds(cells):
    ox, oy = level.PATCH_ORIGIN
    return {cells[(x, oy + dy)] for dy in range(level.PATCH_SIZE) for x in range(ox, ox + level.PATCH_SIZE)}


def kind_failures(cells):
    wanted = {*level.GROUND_TEXTURES, level.GLINT, chasm_assemble.CHASM}
    return [f"patch has no {kind} tile" for kind in sorted(wanted - patch_kinds(cells))]


def stage_failures(cells):
    stages = {level.glint_stage(x) for x, _ in level.glint_tiles(cells)}
    return [f"glint stage {stage} is not in the field" for stage in level.STAGE_BANDS if stage not in stages]


def boulder_failures(cells, boulders):
    failures = [f"boulder at {tile} is not on rock" for tile, _ in boulders if cells[tile] not in ROCK_KINDS]
    states = {state for _, state in boulders}
    failures += [f"no {state} boulder" for state in ("intact", "cracked") if state not in states]
    blocked = {tile for tile, _ in boulders}
    open_field = [tile for tile in level.glint_tiles(cells) if tile in level.reachable_from_sand(cells, set())]
    sealed_field = [tile for tile in level.glint_tiles(cells) if tile in level.reachable_from_sand(cells, blocked)]
    if not open_field:
        failures.append("the glint field is not reachable without the boulders: they seal nothing")
    if sealed_field:
        failures.append(f"{len(sealed_field)} glint tiles are reachable past the boulders")
    return failures


def preview_tile_map(cells):
    tile_map = chasm_assemble.TileMap(["."])
    tile_map.cells = dict(cells)
    return tile_map


def slab_failures(cells):
    chasm_tiles = [tile for tile, kind in cells.items() if kind == chasm_assemble.CHASM]
    beside = {(x, y) for x, y in chasm_tiles for dx, dy in chasm_assemble.NEIGHBOURS if cells.get((x + dx, y + dy)) == level.SLAB}
    return [f"chasm tile {tile} has slab among its neighbours" for tile in sorted(beside)]


def shared_edge_points(tile, step):
    """Sample points along the edge a tile shares with its east (step (1, 0)) or north (step (0, 1)) neighbour."""
    x, y = tile
    along = [(index + 0.5) / EDGE_SAMPLES for index in range(EDGE_SAMPLES)]
    return [(x + 1.0, y + t) for t in along] if step == (1, 0) else [(x + t, y + 1.0) for t in along]


def edge_failures(cells):
    tile_map = preview_tile_map(cells)
    nodes = chasm_assemble.glb_nodes(level.CHASM_GLB)
    placed = {tile: chasm_assemble.tile_triangles(tile_map, tile, nodes, chasm_instance.placed_vertex)[0] for tile in tile_map.chasm_tiles()}
    failures = []
    for tile, step in ((tile, step) for tile in placed for step in ((1, 0), (0, 1))):
        other = (tile[0] + step[0], tile[1] + step[1])
        if other not in placed:
            continue
        first = [chasm_gate.height_at(placed[tile], *point) for point in shared_edge_points(tile, step)]
        second = [chasm_gate.height_at(placed[other], *point) for point in shared_edge_points(tile, step)]
        if chasm_gate.profiles_differ(first, second):
            failures.append(f"chasm tiles {tile} and {other} do not meet along their shared edge")
    return failures


def assembly_failures(cells):
    tile_map = preview_tile_map(cells)
    try:
        tagged, placements = chasm_assemble.assemble(tile_map, chasm_assemble.glb_nodes(level.CHASM_GLB))
    except (ValueError, KeyError) as error:
        return [f"chasm does not assemble: {error}"]
    rows = {placement.row[0] for placement in placements.values()}
    failures = [f"no {family} pieces in the level" for family in ("C", "V") if family not in rows]
    unknown = {kind for _, kind in tagged} - {*level.GROUND_TEXTURES, chasm_assemble.SAND}
    return failures + [f"chasm ground faces take the kind {kind}, which has no material" for kind in sorted(unknown)]


def level_failures(cells, boulders, paths):
    failures = missing_assets(paths) + kind_failures(cells) + stage_failures(cells) + boulder_failures(cells, boulders)
    return failures + slab_failures(cells) + assembly_failures(cells) + edge_failures(cells)


def broken_levels():
    cells, boulders = level.level_cells(), level.boulders()
    ring_gap = dict(cells)
    ring_gap[(level.PATCH_ORIGIN[0] + 15, level.PATCH_ORIGIN[1] + 14)] = level.BEDROCK
    beside_chasm = dict(cells)
    beside_chasm[(level.PATCH_ORIGIN[0] + 13, level.PATCH_ORIGIN[1] + 22)] = level.GLINT
    beside_chasm[(level.PATCH_ORIGIN[0] + 12, level.PATCH_ORIGIN[1] + 22)] = level.GLINT
    slab_beside_crack = dict(cells)
    slab_beside_crack[(level.PATCH_ORIGIN[0] + 3, level.PATCH_ORIGIN[1] + 10)] = level.SLAB
    slab_beside_ring = dict(cells)
    slab_beside_ring[(level.PATCH_ORIGIN[0] + 11, level.PATCH_ORIGIN[1] + 20)] = level.SLAB
    return {
        "slab beside the crack": (slab_beside_crack, boulders, level.asset_paths()),
        "slab beside the crack ring": (slab_beside_ring, boulders, level.asset_paths()),
        "no boulders": (cells, [], level.asset_paths()),
        "missing file": (cells, boulders, [*level.asset_paths(), os.path.join(level.TEXTURE_DIR, "no-such-texture.png")]),
        "boulder on sand": (cells, [((level.PATCH_ORIGIN[0] + 2, level.PATCH_ORIGIN[1] + 2), "intact")], level.asset_paths()),
        "second way in": (ring_gap, boulders, level.asset_paths()),
        "glint beside chasm": (beside_chasm, boulders, level.asset_paths()),
    }


def quarter_turned(triangles, rotation, tile, place=chasm_instance.placed_vertex):
    return chasm_instance.placed_triangles(triangles, rotation + 1, tile, place)


def accepts_rotated_chasm():
    original = chasm_assemble.placed_triangles
    chasm_assemble.placed_triangles = quarter_turned
    try:
        return not level_failures(level.level_cells(), level.boulders(), level.asset_paths())
    finally:
        chasm_assemble.placed_triangles = original


def selftest():
    failed = [name for name, (cells, boulders, paths) in broken_levels().items() if not level_failures(cells, boulders, paths)]
    failed += ["a chasm placed with the wrong rotation"] if accepts_rotated_chasm() else []
    return [f"selftest: the check accepts a level with {name}" for name in failed]


def main():
    failures = level_failures(level.level_cells(), level.boulders(), level.asset_paths())
    if "--selftest" in sys.argv:
        failures += selftest()
    for failure in failures:
        print("FAIL", failure, file=sys.stderr)
    if failures:
        sys.exit(1)
    print("PREVIEW LEVEL OK", "(selftest included)" if "--selftest" in sys.argv else "")


if __name__ == "__main__":
    main()
