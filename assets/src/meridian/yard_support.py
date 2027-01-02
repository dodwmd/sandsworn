"""Seating and connectivity of the yard parts in one GLB, at rest and with the door leaves run out to their open pose (plain Python, numpy).

The rules are structure_support's; this file gives them the yard's tables. `SUPPORTS` (yard_states) names what every part stands
on. The door leaves are guided instead: they must stay inside the wall thickness, inside the wall ends and above the threshold
sink (structure_support.GUIDE_MARGIN of slack), and connectivity joins each leaf to the walls.
"""

import structure_support as rules
import yard_states as layout

welded_pieces = rules.welded_pieces


def guides():
    guide = rules.leaf_guide(layout.KEEP, layout.WALL_THICKNESS, layout.FLOOR, layout.DOOR_SINK, layout.GATE_TOP)
    return {name: guide for name in layout.DOOR_LEAVES}


def support_problems(by_part):
    return rules.support_problems(by_part, layout.SUPPORTS, guides(), layout.GUIDED)
