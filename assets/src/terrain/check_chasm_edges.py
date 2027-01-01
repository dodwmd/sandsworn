"""Shared-edge check for the 15 chasm pieces over the key table of art bible 1b.5.

python3 assets/src/terrain/check_chasm_edges.py

1. Every piece mesh passes the export gate (chasm_gate): triangle limit, footprint, no downward faces, full top-view coverage.
2. Every pair of tiles that can sit side by side in some map (enumerated from the tiles that decide both keys) gets the
   pieces its keys select, in every hash variant, and the top-surface profile along the shared edge must be equal.
3. Every crack opening on a shared edge is 0.5 tile wide and centred; every valley shoulder sits at the 0.1 wall line.
"""

import os
import sys
from itertools import product

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import chasm_gate
import chasm_instance
import chasm_keys
import chasm_pieces

INNER = [(x, y) for x in range(-1, 3) for y in range(-1, 2)]
NORTH_ROW, SOUTH_ROW = 2, -2


def grid_function(grid):
    return lambda x, y: grid.get((x, y), False)


def row_options(grid, row):
    """Variants of the north (or south) neighbours of both tiles over the four tiles in a row two steps out."""
    found = set()
    for bits in product((False, True), repeat=4):
        full = dict(grid)
        full.update({(x, row): bit for x, bit in zip(range(-1, 3), bits, strict=True)})
        chasm = grid_function(full)
        found.add((chasm_keys.tile_variant(chasm, 0, row // 2), chasm_keys.tile_variant(chasm, 1, row // 2)))
    return found


def column_options(grid, column, tile):
    found = set()
    for bits in product((False, True), repeat=3):
        full = dict(grid)
        full.update({(column, y): bit for y, bit in zip(range(-1, 2), bits, strict=True)})
        found.add(chasm_keys.tile_variant(grid_function(full), tile, 0))
    return found


def keys_for(grid, a_north, a_south, b_north, b_south, a_west, b_east):
    chasm = grid_function(grid)
    key_a = chasm_keys.key_at(chasm, 0, 0)
    key_b = chasm_keys.key_at(chasm, 1, 0)
    key_a = key_a._replace(variants=(key_a.variants[0], a_north, a_west, a_south))
    key_b = key_b._replace(variants=(b_east, b_north, key_b.variants[2], b_south))
    return key_a, key_b


def realizable_pairs():
    pairs = set()
    free = [tile for tile in INNER if tile not in ((0, 0), (1, 0))]
    for bits in product((False, True), repeat=len(free)):
        grid = {(0, 0): True, (1, 0): True}
        grid.update(dict(zip(free, bits, strict=True)))
        north, south = row_options(grid, NORTH_ROW), row_options(grid, SOUTH_ROW)
        west, east = column_options(grid, -2, -1), column_options(grid, 3, 2)
        for (a_n, b_n), (a_s, b_s), a_w, b_e in product(north, south, west, east):
            pairs.add(keys_for(grid, a_n, a_s, b_n, b_s, a_w, b_e))
    return pairs


def instances(key):
    placement = chasm_keys.classify(key)
    if placement.piece is None:
        return []
    count = chasm_keys.HASH_VARIANTS.get(placement.piece, 1)
    return [(placement.piece, v, placement.rotation, placement.mirror) for v in range(count)]


def coordinate(index):
    return -0.5 + (index + 0.5) / chasm_gate.SAMPLES


def opening_span(profile):
    """First and last coordinate along the edge where the surface is below the ground, or None."""
    low = [index for index, z in enumerate(profile) if z is not None and z < -0.1]
    if not low:
        return None
    return coordinate(low[0]), coordinate(low[-1])


def span_failures(profile, crack, label):
    span = opening_span(profile)
    step = 1.5 / chasm_gate.SAMPLES
    if span is None:
        return [f"no opening at {label}"]
    if crack:
        return [] if abs(span[0] + 0.25) < step and abs(span[1] - 0.25) < step else [f"crack opening {span} at {label}"]
    ends = [(-0.5, -0.4), (0.4, 0.5)]
    return [
        f"valley rim at {value:.3f}, not on the wall line, at {label}"
        for value, (flush, wall) in zip(span, ends, strict=True)
        if abs(value - flush) > step and abs(value - wall) > step
    ]


def shared_edge_failures(pairs):
    failures, profiles = [], {}

    def profile(instance, side):
        key = (instance, side)
        if key not in profiles:
            profiles[key] = chasm_gate.edge_profile(chasm_instance.piece_instance(*instance), side)
        return profiles[key]

    checked = 0
    for key_a, key_b in sorted(pairs):
        for a, b in product(instances(key_a), instances(key_b)):
            checked += 1
            first, second = profile(a, 0), profile(b, 2)
            if chasm_gate.profiles_differ(first, second):
                failures.append(f"edge mismatch {chasm_keys.classify(key_a).row} {a} | {chasm_keys.classify(key_b).row} {b}")
            else:
                crack = "crack" in (chasm_keys.variant_name(key_a), chasm_keys.variant_name(key_b))
                failures += span_failures(first, crack, f"{a} | {b}")
    print(f"EDGES {len(pairs)} key pairs, {checked} piece pairs, {len(profiles)} edge profiles")
    return failures


def piece_failures():
    failures = []
    for piece in chasm_pieces.PIECE_NAMES:
        for variant in range(chasm_keys.HASH_VARIANTS.get(piece, 1)):
            mesh = chasm_pieces.build_piece_mesh(piece, variant)
            failures += chasm_gate.gate_failures(f"{piece}[{variant}]", mesh)
    return failures


def main():
    failures = piece_failures()
    failures += shared_edge_failures(realizable_pairs())
    print("EDGES " + ("FAIL: " + "; ".join(sorted(set(failures))[:12]) if failures else "OK"))
    print(f"EDGES {len(failures)} failures")
    raise SystemExit(1 if failures else 0)


if __name__ == "__main__":
    main()
