"""Working-beat check: the gate door leaves and the bridge crane must have room for their full travel, in every state.

Each door leaf slides along X into the wall wing beside the gate (the outer leaf 0.34 tile, the leading leaf 0.62 tile in all,
because it rides on the outer leaf) and the crane runs 0.5 tile along the runway (chapter 10, appendix D). From the pose a
state gives them (the damage table's shift, the node chain included), the swept box of each connected piece of the mover
(the crane's arm, cable and hook block are three pieces) runs to its open pose, in the part's own axes. Any surface of
another part inside the box is a collision, except the designed overlaps: a leaf passes through the wall reveal at the gate
edge and sinks below the threshold, the crane wraps the runway beams.
"""

import numpy as np

import factory_states as layout
import slab_works_check as gltf
import structure_travel as sweep


BEAM_MARGIN = 0.002


def box(low, high):
    return np.array(low, dtype=float), np.array(high, dtype=float)


def door_allowed():
    """The reveal slots in the wall ends at the gate edge, and the threshold the leaves sink into."""
    y0, y1 = layout.HALL[2], layout.HALL[2] + layout.WALL_THICKNESS
    slots = [box((edge - 0.01, y0, layout.FLOOR - 0.01), (edge + 0.01, y1, layout.GATE_TOP + 0.01)) for edge in layout.GATE]
    return slots + [box((layout.GATE[0], y0, layout.FLOOR - 0.01), (layout.GATE[1], y1, layout.FLOOR + 0.01))]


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


def runway_beams(model):
    """World boxes of the runway beams, the connected pieces of the runway part."""
    if "runway" not in model.parts:
        return []
    matrix = model.source_matrix("runway")
    corners = [sweep.to_world(matrix, np.array([piece.min(axis=0), piece.max(axis=0)])) for piece in pieces(model, "runway")]
    return [box(low - BEAM_MARGIN, high + BEAM_MARGIN) for low, high in corners]


def movers(model):
    """(part, axis, travel left, label, allowed volumes) for every animated part that is present."""
    doors = [(name, 0, layout.open_shift(name) - layout.shift_along(model.wear, name, 0), "door", door_allowed()) for name in layout.DOOR_LEAVES]
    crane = ("crane", 0, layout.CRANE_TRAVEL - layout.shift_along(model.wear, "crane", 0), "crane", runway_beams(model))
    return [mover for mover in doors + [crane] if mover[0] in model.parts]


def travel_problems(model):
    problems = []
    for name, axis, travel, label, allowed in movers(model):
        hits = {}
        for verts in pieces(model, name):
            for part, count in sweep.collisions(model, name, verts, axis, travel, allowed).items():
                hits[part] = hits.get(part, 0) + count
        problems += [f"{label} {name} travel of {travel:.2f} tile hits {part} ({count} surface points)" for part, count in hits.items()]
    return problems


def posed_triangles(model):
    """The world triangles with every animated part run out to its open pose (a node move along X)."""
    by_part = model.triangles_by_part()
    for name, axis, travel, _, _ in movers(model):
        by_part[name] = by_part[name] + np.eye(3)[axis] * travel
    return np.concatenate(list(by_part.values()))
