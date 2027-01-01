"""Working-beat check: the gate door and the gantry carriage must have room for their full travel, in every state.

The door rises 0.3 tile and the carriage runs 0.4 tile along the rail (chapter 10, appendix B). From the pose a state gives
them (the damage table's shift), each part's swept box runs to rest plus that travel, in the part's own axes. Any surface of
another part inside the shrunken box is a collision (the door through the header, a band or the roof; the carriage into a wall).
"""

import numpy as np

import slab_works_states as states

CLEAR = 0.002
SPACING = 0.01
TRAVELS = {"gate_door": (2, 0.3, "door"), "gantry": (1, 0.4, "carriage")}


def lifted(wear, name, axis):
    return states.STATE[wear].get("shift", {}).get(name, (0.0, 0.0, 0.0))[axis]


def surface_points(triangles):
    """Points on every triangle, at most SPACING apart along the longest edge."""
    out = [triangles.reshape(-1, 3)]
    for a, b, c in triangles:
        steps = int(np.ceil(max(np.linalg.norm(b - a), np.linalg.norm(c - a), np.linalg.norm(c - b)) / SPACING))
        for i in range(1, steps):
            for j in range(1, steps - i):
                out.append((a + (b - a) * i / steps + (c - a) * j / steps)[None, :])
    return np.vstack(out)


def to_local(matrix, points):
    return (np.c_[points, np.ones(len(points))] @ np.linalg.inv(matrix).T)[:, :3]


def swept_box(local, axis, remaining):
    low, high = local.min(axis=0), local.max(axis=0)
    high[axis] += max(remaining, 0.0)
    return low + CLEAR, high - CLEAR


def collisions(model, name, axis, remaining, exempt=(), verts=None):
    """Surface points of every other part inside the swept box (`remaining` travel left), by part name; `exempt` parts are
    embraced or sunk into by design. The box is that of `verts` (part-local), the whole part by default."""
    matrix = model.source_matrix(name)
    low, high = swept_box(model.local_verts(name) if verts is None else verts, axis, remaining)
    hit = {}
    for part, tris in model.triangles_by_part().items():
        local = to_local(matrix, tris.reshape(-1, 3)).reshape(-1, 3, 3) if part != name and part not in exempt else tris[:0]
        near = [t for t in local if np.all(t.max(axis=0) > low) and np.all(t.min(axis=0) < high)]
        if near:
            points = surface_points(np.array(near))
            count = int(np.all((points > low) & (points < high), axis=1).sum())
            if count:
                hit[part] = count
    return hit


def travel_problems(model):
    problems = []
    for name, (axis, distance, label) in TRAVELS.items():
        if name in model.parts:
            problems += [f"{label} travel of {distance} tile hits {part} ({count} surface points)" for part, count in collisions(model, name, axis, distance - lifted(model.wear, name, axis)).items()]
    return problems
