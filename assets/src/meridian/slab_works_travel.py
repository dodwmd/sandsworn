"""Working-beat check: the gate door and the gantry carriage must have room for their full travel, in every state.

The door rises 0.3 tile and the carriage runs 0.4 tile along the rail (chapter 10, appendix B). From the pose a state gives
them (the damage table's shift), each part's swept box runs to rest plus that travel, in the part's own axes (the sweep is
structure_travel's). Any surface of another part inside the shrunken box is a collision (the door through the header, a band or
the roof; the carriage into a wall).
"""

import slab_works_states as states
import structure_travel as sweep

TRAVELS = {"gate_door": (2, 0.3, "door"), "gantry": (1, 0.4, "carriage")}


def lifted(wear, name, axis):
    return states.STATE[wear].get("shift", {}).get(name, (0.0, 0.0, 0.0))[axis]


def collisions(model, name, axis, distance):
    """Surface points of every other part inside the swept box, by part name."""
    remaining = max(distance - lifted(model.wear, name, axis), 0.0)
    return sweep.collisions(model, name, model.local_verts(name), axis, remaining)


def travel_problems(model):
    problems = []
    for name, (axis, distance, label) in TRAVELS.items():
        if name in model.parts:
            problems += [f"{label} travel of {distance} tile hits {part} ({count} surface points)" for part, count in collisions(model, name, axis, distance).items()]
    return problems
