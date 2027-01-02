"""UV guard for one structure GLB: its (position, UV) corners must be the ones stored in the committed wear<N>_uv.npy (plain Python, numpy).

The committed file holds one row per mesh loop: position x, y, z (source axes) and u, v (Blender, v up). The GLB stores the
same corners with v flipped and node-animated parts at their node pose, so `shift_of(part)` gives the offset to move a part back
by (zero for parts that carry their damage in their geometry). A part that turns as a node cannot be moved back by a shift, so
`uv_rest_problems` takes `rest_points(model, name)`, the part's corners at rest. Every GLB corner must have a stored row within TOLERANCE in
position and UV, and every stored row a GLB corner. A change that moves only the UVs of a part (the positions, and so the
determinism script's position check, stay the same) fails here.
"""

import os

import numpy as np

from compare_glb import accessor

TOLERANCE = 2e-4
CELL = 1e-3
NEIGHBOURS = np.array([(dx, dy, dz) for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1)])


def glb_corners(model, rest_points):
    """Unique (x, y, z, u, v) rows of the GLB with every part at rest and v as Blender stores it."""
    rows = []
    for name, node in model.parts.items():
        points = rest_points(model, name)
        prim = model.doc["meshes"][model.doc["nodes"][node]["mesh"]]["primitives"][0]
        uv = accessor(model.doc, model.bin, prim["attributes"]["TEXCOORD_0"]).astype(np.float64)
        used = np.unique(accessor(model.doc, model.bin, prim["indices"]).ravel())
        rows.append(np.c_[points[used], uv[used, 0], 1.0 - uv[used, 1]])
    return np.vstack(rows)


def cells(rows):
    table = {}
    for index, key in enumerate(map(tuple, np.floor(rows[:, :3] / CELL).astype(int))):
        table.setdefault(key, []).append(index)
    return table


def unmatched(rows, others):
    """Indices of the rows with no row of `others` within TOLERANCE in all five columns."""
    table, missing = cells(others), []
    for index, row in enumerate(rows):
        base = np.floor(row[:3] / CELL).astype(int)
        near = [i for offset in NEIGHBOURS for i in table.get(tuple(base + offset), ())]
        if not near or np.abs(others[near] - row).max(axis=1).min() > TOLERANCE:
            missing.append(index)
    return missing


def shifted_points(shift_of):
    return lambda model, name: model.corner_data(model.parts[name])[0] - np.array(shift_of(name))


def uv_problems(model, maps, shift_of=lambda name: (0.0, 0.0, 0.0)):
    return uv_rest_problems(model, maps, shifted_points(shift_of))


def uv_rest_problems(model, maps, rest_points):
    path = os.path.join(maps, f"wear{model.wear}_uv.npy")
    if not os.path.exists(path):
        return [f"{path} is missing"]
    stored, found = np.load(path).astype(np.float64), glb_corners(model, rest_points)
    problems = []
    for label, rows, others in (("GLB corner", found, stored), ("stored UV row", stored, found)):
        missing = unmatched(rows, others)
        if missing:
            problems.append(f"{len(missing)} {label}s of wear {model.wear} have no match, first {np.round(rows[missing[0]], 4).tolist()}")
    return problems
