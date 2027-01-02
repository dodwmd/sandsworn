"""Fine sweep of the closed yard gate for rays that thread between the door leaves (plain Python with numpy).

The sweep is structure_sweep's; this file only names the yard's gate box: the wall thickness deep and 0.42 either side of the centre
line (the reach of a door leaf), from just under the floor to just over the gate head.
"""

import structure_sweep as sweep
import yard_states as layout

LEAF_REACH = 0.42
GATE_BOX = sweep.gate_box(LEAF_REACH, layout.KEEP[2], layout.WALL_THICKNESS, layout.FLOOR, layout.GATE_TOP)


def sweep_problems(triangles, hall):
    return sweep.sweep_problems(triangles, hall, GATE_BOX)
