"""Working-beat check: the gate door and the bridge crane must have room for their full travel, in every state.

The door rises 0.3 tile and the crane runs 0.5 tile along the runway (chapter 10, appendix D). From the pose a state gives
them (the damage table's shift), the swept box of each connected piece of the mover (the crane's arm, cable and hook block are
three pieces) runs to rest plus that travel, in the part's own axes. Any surface of another part inside a shrunken box is a
collision (the door into the header end, a roof section or the frame; the crane into a post, a tie, the roof or a pilaster).
The door reaches into the wall reveals and sinks below the threshold, and the crane wraps the runway beams, by design, so
those parts are exempt for that mover only.
"""

import numpy as np

import factory_states as layout
import slab_works_check as gltf
import slab_works_travel as sweep

TRAVELS = {"gate_door": (2, 0.3, "door", ("walls", "wall_header", "plinth")), "crane": (0, 0.5, "crane", ("runway",))}


def lifted(wear, name, axis):
    return layout.STATE[wear].get("shift", {}).get(name, (0.0, 0.0, 0.0))[axis]


def pieces(model, name):
    """Part-local vertex arrays of the connected pieces of a part; pieces that only interpenetrate stay apart."""
    prim = model.doc["meshes"][model.doc["nodes"][model.parts[name]]["mesh"]]["primitives"][0]
    points = gltf.to_blender(gltf.accessor(model.doc, model.bin, prim["attributes"]["POSITION"]).astype(np.float64))
    keys = [tuple(np.round(point, 4)) for point in points]
    triangles = gltf.accessor(model.doc, model.bin, prim["indices"]).ravel().reshape(-1, 3)
    parent = {}

    def find(key):
        while parent.setdefault(key, key) != key:
            parent[key] = parent[parent[key]]
            key = parent[key]
        return key

    for a, b, c in triangles:
        parent[find(keys[a])] = find(keys[b])
        parent[find(keys[b])] = find(keys[c])
    groups = {}
    for key, point in zip(keys, points):
        groups.setdefault(find(key), []).append(point)
    return [np.array(group) for group in groups.values()]


def travel_problems(model):
    problems = []
    for name, (axis, distance, label, exempt) in TRAVELS.items():
        if name not in model.parts:
            continue
        hits = {}
        for verts in pieces(model, name):
            for part, count in sweep.collisions(model, name, axis, distance - lifted(model.wear, name, axis), exempt, verts).items():
                hits[part] = hits.get(part, 0) + count
        problems += [f"{label} travel of {distance} tile hits {part} ({count} surface points)" for part, count in hits.items()]
    return problems
