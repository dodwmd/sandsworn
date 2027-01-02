"""Closed-plant check: no camera ray may reach the hall interior through a gap in the skin (plain Python with numpy).

The rays are structure_interior's and the fine sweep of the service door is structure_sweep's, around the door box. It applies to
the states where both roof halves and the door stand (a missing roof is meant to show the inside).
"""

import numpy as np

import power_states as layout
import structure_interior as interior
import structure_sweep as sweep

INNER = layout.KEEP[1] - layout.WALL_THICKNESS
INTERIOR_LOW = np.array([-INNER, layout.KEEP[2] + layout.WALL_THICKNESS, layout.FLOOR])
INTERIOR_HIGH = np.array([INNER, layout.KEEP[3] - layout.WALL_THICKNESS, layout.WALL_TOP])
DOOR_BOX = sweep.gate_box(layout.GATE[1] + layout.DOOR_REACH, layout.KEEP[2], layout.WALL_THICKNESS, layout.FLOOR, layout.GATE_TOP)


def door_sweep(triangles, hall):
    return sweep.sweep_problems(triangles, hall, DOOR_BOX)


def applies(model):
    return all(name in model.parts for name in (*layout.ROOFS, "door"))


def interior_problems(model):
    if not applies(model):
        return []
    return interior.interior_problems(model, (INTERIOR_LOW, INTERIOR_HIGH), door_sweep)
