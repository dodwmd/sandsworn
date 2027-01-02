"""Procedural cast-concrete paint for the power plant high poly (bake source only).

The concrete layers are slab_works_paint's; the soot point (the east stack top), the scorch fans and the wreck TEAM grey (scorched to
0.55 of the concrete luminance, not the lighter default) are the plant's own.
"""

import slab_works_paint as concrete
from power_states import STACK_SITES, STACK_TOP

SOOT_POINT = (*STACK_SITES["stack_1"], STACK_TOP)
WRECK_TEAM_FLOOR, WRECK_TEAM_SCALE = 0.05, 0.55
SCORCH_FANS = {
    100: [],
    60: [((*STACK_SITES["stack_1"], STACK_TOP - 0.05), 0.16), ((0.3, -0.5, 0.5), 0.2), ((-0.3, -0.5, 0.4), 0.16)],
    25: [((*STACK_SITES["stack_1"], 0.80), 0.24), ((-0.4, 0.2, 0.5), 0.3), ((0.0, -0.5, 0.5), 0.24), ((0.4, 0.5, 0.3), 0.22)],
    0: [((-0.2, 0.0, 0.2), 0.5), ((0.2, 0.2, 0.3), 0.5), ((0.0, -0.4, 0.15), 0.35), ((0.4, -0.1, 0.2), 0.3)],
}


def build_material(wear, shaded=False, seat=None):
    return concrete.build_material(wear, shaded, seat, SOOT_POINT, SCORCH_FANS, WRECK_TEAM_FLOOR, WRECK_TEAM_SCALE)
