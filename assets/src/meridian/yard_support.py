"""Seating and connectivity of the yard parts in one GLB, at rest and with the door leaves run out to their open pose (plain Python, numpy).

`SUPPORTS` and `GUIDED` (yard_states) feed structure_support: every part is seated on its supports and every welded piece reaches
the ground. The door leaves are guided instead of seated: they must stay inside the wall thickness, inside the wall ends and above
the threshold sink (`guide_problems`).
"""

import barracks_support as contact
import structure_support as support
import yard_states as layout

GUIDE_MARGIN = 0.005


def guide_problems(by_part):
    """A door leaf stays inside the wall thickness and the wall ends, above its threshold sink, in every pose."""
    problems = []
    y0, y1 = layout.KEEP[2] + GUIDE_MARGIN, layout.KEEP[2] + layout.WALL_THICKNESS - GUIDE_MARGIN
    for name in layout.DOOR_LEAVES:
        if name not in by_part:
            continue
        low, high = contact.bounds(by_part[name])
        inside = low[1] >= y0 and high[1] <= y1 and low[0] >= layout.KEEP[0] + GUIDE_MARGIN and high[0] <= layout.KEEP[1] - GUIDE_MARGIN
        sunk = layout.FLOOR - layout.DOOR_SINK - GUIDE_MARGIN <= low[2] <= layout.FLOOR and high[2] <= layout.GATE_TOP + GUIDE_MARGIN
        if not inside or not sunk:
            problems.append(f"{name} leaves its guide: x {low[0]:.3f}..{high[0]:.3f}, y {low[1]:.3f}..{high[1]:.3f}, z {low[2]:.3f}..{high[2]:.3f}")
    return problems


def support_problems(by_part):
    return support.seat_problems(by_part, layout.SUPPORTS) + guide_problems(by_part) + support.connectivity_problems(by_part, layout.GUIDED)
