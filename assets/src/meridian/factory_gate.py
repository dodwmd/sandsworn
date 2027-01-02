"""Closed-door aperture check on one factory GLB (plain Python with numpy, no Blender).

The leaves are full height, so the aperture is a plan problem: a ray that enters the gate opening on the south face of the wall
at a plan angle to the gate normal must meet a door leaf or the wall end before it has crossed the wall thickness. Rays are
swept over both sides, the angles in ANGLES, and the whole opening width. Only states with the door at rest or nearly so are
checked (a door shoved open by damage is meant to show a gap).
"""

import numpy as np

import factory_states as layout

ANGLES = (0, 15, 30, 45, 60)
STEP = 0.0005
ACROSS = 0.004
CLOSED_SHIFT = 0.05


def leaf_rectangles(model):
    """Plan rectangles (x0, x1, y0, y1) of every door leaf in its world pose."""
    by_part = model.triangles_by_part()
    rectangles = []
    for name in layout.DOOR_LEAVES:
        points = by_part[name].reshape(-1, 3)
        rectangles.append((points[:, 0].min(), points[:, 0].max(), points[:, 1].min(), points[:, 1].max()))
    return rectangles


def blocked(rectangles, x, y):
    inside_wall = abs(x) >= layout.GATE[1]
    return inside_wall or any(x0 <= x <= x1 and y0 <= y <= y1 for x0, x1, y0, y1 in rectangles)


def leaks(rectangles, degrees):
    """Entry x positions on the south face (at plan angle `degrees`, either side) whose ray crosses the wall without a hit."""
    slope = np.tan(np.radians(degrees))
    depths = np.arange(0.0, layout.WALL_THICKNESS + STEP, STEP)
    entries = np.arange(layout.GATE[0], layout.GATE[1] + ACROSS, ACROSS)
    found = []
    for side in (-1, 1):
        for x in entries:
            path = [(x + side * slope * depth, layout.HALL[2] + depth) for depth in depths]
            if not any(blocked(rectangles, px, py) for px, py in path):
                found.append((side, x))
    return found


def gate_problems(model):
    if not all(leaf in model.parts for leaf in layout.DOOR_LEAVES):
        return []
    shifts = [abs(layout.shift_along(model.wear, leaf, 0)) for leaf in layout.DOOR_LEAVES]
    if max(shifts) > CLOSED_SHIFT:
        return []
    rectangles = leaf_rectangles(model)
    problems = []
    for degrees in ANGLES:
        found = leaks(rectangles, degrees)
        if found:
            problems.append(f"closed door lets {len(found)} rays through at {degrees} degrees off the gate normal, e.g. side {found[0][0]} at x {found[0][1]:.3f}")
    return problems
