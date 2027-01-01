"""Assemble the review maps and require every piece row they are meant to show (art bible 1b.5).

python3 assets/src/terrain/check_chasm_maps.py
"""

import os
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import chasm_assemble
import chasm_gate
import chasm_maps

REQUIRED_ROWS = {
    "crack": {"C1", "C2", "C3", "C4", "C5", "C6"},
    "valley": {"C2", "C3", "V1", "V2", "V3", "V6", "V7b", "V9"},
    "junction": {"C2", "C3", "V1", "V3", "V6", "V7b", "V9"},
}


def check_map(name):
    tile_map = chasm_assemble.TileMap(chasm_maps.MAPS[name]())
    try:
        triangles, placements = chasm_assemble.assemble(tile_map)
    except ValueError as error:
        return [f"{name}: {error}"]
    rows = Counter(placement.row for placement in placements.values())
    print(f"MAP {name}: {len(placements)} chasm tiles, {len(triangles)} triangles, rows {dict(sorted(rows.items()))}")
    failures = [f"{name}: row {row} is missing" for row in sorted(REQUIRED_ROWS[name] - set(rows))]
    if any(chasm_gate.area(*face) < -1e-9 for face, _ in triangles):
        failures.append(f"{name}: an assembled face points down")
    return failures


if __name__ == "__main__":
    problems = [failure for name in chasm_maps.MAPS for failure in check_map(name)]
    print("MAPS " + ("FAIL: " + "; ".join(problems) if problems else "OK"))
    raise SystemExit(1 if problems else 0)
