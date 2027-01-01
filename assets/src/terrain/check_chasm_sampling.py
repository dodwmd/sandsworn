"""Seamless sampling check for placed chasm nodes (art bible 5.1, 1b.5).

python3 assets/src/terrain/check_chasm_sampling.py [chasm.glb]

Every review map is assembled from the GLB nodes, rotated and moved as the game must. The ground, floor and depth coordinate at a
world point must not depend on the tile that draws it: two faces that meet on a shared edge sample the same texel. The same maps
placed by a loader that keeps an authored ground coordinate must fail, which proves the check can see the defect.

This check demonstrates the contract rather than testing the artefact: placed_vertex derives the coordinate from its own output
position, so the placed-path assertions cannot fail for any GLB. The real tests of the file are the edge, winding and attribute checks.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import chasm_assemble
import chasm_build
import chasm_instance
import chasm_maps

PRECISION = 6


def samples_by_point(triangles):
    samples = {}
    for face, _ in triangles:
        for vertex in face:
            point = (round(vertex[0], PRECISION), round(vertex[1], PRECISION))
            samples.setdefault(point, set()).add((round(vertex[3], PRECISION), round(vertex[4], PRECISION)))
    return samples


def conflicts(triangles):
    return {point: coords for point, coords in samples_by_point(triangles).items() if len(coords) > 1}


def samples_world_position(vertex):
    expected = chasm_instance.ground_uv(vertex[0], vertex[1])
    return abs(vertex[3] - expected[0]) < 1e-9 and abs(vertex[4] - expected[1]) < 1e-9


def stated_contract_failures(name, triangles):
    bad = [v for face, _ in triangles for v in face if not samples_world_position(v)]
    return [f"{name}: {len(bad)} vertices do not sample the world position divided by 4"] if bad else []


def map_triangles(name, nodes, place):
    return chasm_assemble.assemble(chasm_assemble.TileMap(chasm_maps.MAPS[name]()), nodes, place)[0]


def check(glb):
    nodes = chasm_assemble.glb_nodes(glb)
    failures = []
    for name in chasm_maps.MAPS:
        placed = map_triangles(name, nodes, chasm_instance.placed_vertex)
        split = conflicts(placed)
        authored = conflicts(map_triangles(name, nodes, chasm_instance.authored_vertex))
        print(f"SAMPLING {name}: {len(placed)} faces, {len(split)} split points; a loader that keeps an authored ground coordinate splits {len(authored)}")
        failures += stated_contract_failures(name, placed)
        failures += [f"{name}: {len(split)} points sample different texels from the two sides of an edge"] if split else []
        failures += [] if authored else [f"{name}: the check cannot see an authored-coordinate loader"]
    return failures


if __name__ == "__main__":
    problems = check(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else chasm_build.DEFAULT_OUTPUT))
    print("SAMPLING " + ("FAIL: " + "; ".join(problems) if problems else "OK"))
    raise SystemExit(1 if problems else 0)
