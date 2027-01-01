"""Working-beat check: the gantry head must have room for its full travel, in every state.

The head (sleeves, cross beam, hood and chute) lowers 0.15 tile along Z (chapter 10, appendix D). From the pose a state gives it (the
damage table's shift), the swept box of each connected piece of the head runs to its lowered pose, in the part's own axes. Any
surface of another part inside the box is a collision, except the designed overlap: each sleeve and the beam end pass over the
post they ride on. The exempt volumes are the two posts, nothing else. The sweep tests surface points on a 0.01 grid in the swept box; the
lowered head is also tested against every other part as exact triangle crossings (lowered_crossings), which is the solid test.
"""

import numpy as np

import factory_travel
import refinery_dock as dock
import refinery_states as layout
import structure_travel as sweep

POST_MARGIN = 0.002
DESIGNED = ("gantry_legs",)
AXIS_Z = 2


def box(low, high):
    return np.array(low, dtype=float), np.array(high, dtype=float)


def post_volumes(model):
    """World boxes of the two gantry posts, the connected pieces of the legs part."""
    if "gantry_legs" not in model.parts:
        return []
    matrix = model.source_matrix("gantry_legs")
    corners = [sweep.to_world(matrix, np.array([piece.min(axis=0), piece.max(axis=0)])) for piece in factory_travel.pieces(model, "gantry_legs")]
    return [box(low - POST_MARGIN, high + POST_MARGIN) for low, high in corners]


def movers(model):
    """(part, axis, travel left, allowed volumes) for the gantry head when it is present."""
    if "gantry_head" not in model.parts:
        return []
    travel = -layout.GANTRY_TRAVEL - layout.shift_along(model.wear, "gantry_head", AXIS_Z)
    return [("gantry_head", AXIS_Z, travel, post_volumes(model))]


def travel_problems(model):
    problems = []
    for name, axis, travel, allowed in movers(model):
        hits = {}
        for verts in factory_travel.pieces(model, name):
            for part, count in sweep.collisions(model, name, verts, axis, travel, allowed).items():
                hits[part] = hits.get(part, 0) + count
        problems += [f"gantry head {name} travel of {travel:.2f} tile hits {part} ({count} surface points)" for part, count in hits.items()]
    return problems


def posed_triangles(model):
    """The world triangles with the head lowered to the end of its travel (a node move along Z)."""
    by_part = model.triangles_by_part()
    for name, axis, travel, _ in movers(model):
        by_part[name] = by_part[name] + np.eye(3)[axis] * travel
    return np.concatenate(list(by_part.values()))


def lowered_crossings(model):
    """The head at the end of its travel against every other part, as exact triangle crossings; the posts it rides are designed."""
    if "gantry_head" not in model.parts:
        return []
    by_part = dock.lowered(model.triangles_by_part())
    head = by_part.pop("gantry_head")
    return [f"gantry head lowered crosses {name}" for name, triangles in by_part.items() if name not in DESIGNED and dock.soups_cross(head, triangles)]
