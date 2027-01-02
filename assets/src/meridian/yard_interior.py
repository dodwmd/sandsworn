"""Closed-yard check: no camera ray may reach the hall interior through a gap in the skin (plain Python with numpy).

The rays are structure_interior's. It applies to the states where both roof halves stand and the door is at rest or nearly so (an
open door or a missing roof is meant to show the inside); the fine sweep of the gate is yard_gate_sweep's.
"""

import numpy as np

import structure_interior as interior
import yard_gate_sweep as sweep
import yard_states as layout

CLOSED_SHIFT = 0.05
INNER = layout.KEEP[1] - layout.WALL_THICKNESS
INTERIOR_LOW = np.array([-INNER, layout.KEEP[2] + layout.WALL_THICKNESS, layout.FLOOR])
INTERIOR_HIGH = np.array([INNER, layout.KEEP[3] - layout.WALL_THICKNESS, layout.WALL_TOP])


def applies(model):
    """The roof stands whole and the door leaves are at rest or nearly so."""
    roofs = all(roof in model.parts for roof in layout.ROOFS)
    leaves = all(leaf in model.parts for leaf in layout.DOOR_LEAVES)
    return roofs and leaves and max(abs(layout.own_shift(model.wear, leaf)[0]) for leaf in layout.DOOR_LEAVES) <= CLOSED_SHIFT


def interior_problems(model):
    if not applies(model):
        return []
    return interior.interior_problems(model, (INTERIOR_LOW, INTERIOR_HIGH), sweep.sweep_problems)
