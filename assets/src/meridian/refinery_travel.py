"""Working-beat check: the gantry head must have room for its full travel, in every state.

The head (two sleeves, a beam from each into the hood, the hood and the chute) lowers 0.15 tile along Z (chapter 10, appendix D). From the pose a state gives it (the
damage table's shift), the swept box of each connected piece of the head runs to its lowered pose, in the part's own axes. Any
surface of another part inside the box is a collision, except the designed overlap: each sleeve and the beam on it pass over the
post they ride on. The exempt volumes are the two posts and the intake bin (the chute tip dips into its open top, which a swept box cannot tell from a
hit). The sweep tests surface points on a 0.01 grid in the swept box; the head is also tested against every other part as exact
triangle crossings at every STEP of its travel down to 0.15 below its pose (travel_crossings), which is the solid test and the one
that covers the bin.
"""

import numpy as np

import factory_travel
import refinery_dock as dock
import refinery_states as layout
import structure_travel as sweep

POST_MARGIN = 0.002
DESIGNED = ("gantry_legs",)
STEP = 0.01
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


def bin_volumes(model):
    """The world box of the intake bin, whose open top the chute tip enters."""
    if "intake_bin" not in model.parts:
        return []
    points = model.verts("intake_bin")
    return [box(points.min(axis=0) - POST_MARGIN, points.max(axis=0) + POST_MARGIN)]


def movers(model):
    """(part, axis, travel left, allowed volumes) for the gantry head when it is present."""
    if "gantry_head" not in model.parts:
        return []
    travel = -layout.GANTRY_TRAVEL - layout.shift_along(model.wear, "gantry_head", AXIS_Z)
    return [("gantry_head", AXIS_Z, travel, post_volumes(model) + bin_volumes(model))]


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


def travel_crossings(model):
    """The head at every STEP of its travel, down to 0.15 below its pose, against every other part as exact triangle crossings; the posts it rides are designed."""
    if "gantry_head" not in model.parts:
        return []
    by_part = model.triangles_by_part()
    head = by_part.pop("gantry_head")
    solids = {name: triangles for name, triangles in by_part.items() if name not in DESIGNED}
    problems = []
    for k in range(round(layout.GANTRY_TRAVEL / STEP) + 1):
        moved = head - np.array([0.0, 0.0, k * STEP])
        problems += [f"gantry head {k * STEP:.2f} below its pose crosses {name}" for name, triangles in solids.items() if dock.boxes_meet(moved, triangles) and dock.soups_cross(moved, triangles)]
    return problems
