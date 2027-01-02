"""Seating and connectivity of the power plant parts in one GLB (plain Python, numpy); the rules are structure_support's.

`SUPPORTS` (power_states) names what every part stands on: the roof halves on the wall tops, the turbine on the west half, the
stacks and guy anchors on the east half, the duct and the cabinets on the plinth. The closed service door is guided instead: it
must stay inside the wall thickness, inside the wall ends and above the threshold sink, and connectivity joins it to the walls.
"""

import power_states as layout
import structure_support as rules


def guides():
    return {"door": rules.leaf_guide(layout.KEEP, layout.WALL_THICKNESS, layout.FLOOR, layout.DOOR_SINK, layout.GATE_TOP)}


def support_problems(by_part):
    return rules.support_problems(by_part, layout.SUPPORTS, guides(), layout.GUIDED, layout.REQUIRED)
