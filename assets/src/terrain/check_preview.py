"""Checks of the preview level: plain python, no Blender.

python3 assets/src/terrain/check_preview.py [--selftest]

The level uses only committed assets (every path exists), every ground family, all four glint stages, a crack and a valley
that assemble from the GLB nodes, and boulders that seal the only way into the glint field. --selftest breaks copies of the
level on purpose (a missing boulder, a missing file, an unsealed ring, a glint tile beside the chasm) and requires the check to fail.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import chasm_assemble
import preview_level as level

ROCK_KINDS = (level.BEDROCK, level.SCREE)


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


def assembly_failures(cells):
    tile_map = chasm_assemble.TileMap(["."])
    tile_map.cells = dict(cells)
    try:
        tagged, placements = chasm_assemble.assemble(tile_map, chasm_assemble.glb_nodes(level.CHASM_GLB))
    except (ValueError, KeyError) as error:
        return [f"chasm does not assemble: {error}"]
    rows = {placement.row[0] for placement in placements.values()}
    failures = [f"no {family} pieces in the level" for family in ("C", "V") if family not in rows]
    unknown = {kind for _, kind in tagged} - {*level.GROUND_TEXTURES, chasm_assemble.SAND}
    return failures + [f"chasm ground faces take the kind {kind}, which has no material" for kind in sorted(unknown)]


def level_failures(cells, boulders, paths):
    return missing_assets(paths) + kind_failures(cells) + stage_failures(cells) + boulder_failures(cells, boulders) + assembly_failures(cells)


def broken_levels():
    cells, boulders = level.level_cells(), level.boulders()
    ring_gap = dict(cells)
    ring_gap[(level.PATCH_ORIGIN[0] + 15, level.PATCH_ORIGIN[1] + 14)] = level.BEDROCK
    beside_chasm = dict(cells)
    beside_chasm[(level.PATCH_ORIGIN[0] + 13, level.PATCH_ORIGIN[1] + 22)] = level.GLINT
    beside_chasm[(level.PATCH_ORIGIN[0] + 12, level.PATCH_ORIGIN[1] + 22)] = level.GLINT
    return {
        "no boulders": (cells, [], level.asset_paths()),
        "missing file": (cells, boulders, [*level.asset_paths(), os.path.join(level.TEXTURE_DIR, "no-such-texture.png")]),
        "boulder on sand": (cells, [((level.PATCH_ORIGIN[0] + 2, level.PATCH_ORIGIN[1] + 2), "intact")], level.asset_paths()),
        "second way in": (ring_gap, boulders, level.asset_paths()),
        "glint beside chasm": (beside_chasm, boulders, level.asset_paths()),
    }


def selftest():
    failed = []
    for name, (cells, boulders, paths) in broken_levels().items():
        if not level_failures(cells, boulders, paths):
            failed.append(name)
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
