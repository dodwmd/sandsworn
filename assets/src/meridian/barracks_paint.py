"""Procedural cast-concrete paint for the barracks high poly (bake source only).

The concrete layers are slab_works_paint's; the soot point, the scorch fans and the wreck TEAM floor (a scorched dark grey, not
the lighter default) are the barracks' own.
"""

import slab_works_paint as concrete
from barracks_states import LID_TOP, STACK_CENTRE, STACK_TOP

SOOT_POINT = (*STACK_CENTRE, STACK_TOP)
WRECK_TEAM_FLOOR = 0.05
SCORCH_FANS = {
    100: [],
    60: [((*STACK_CENTRE, STACK_TOP - 0.06), 0.20), ((-0.55, -0.38, 0.62), 0.22), ((0.62, 0.0, 0.62), 0.20)],
    25: [((*STACK_CENTRE, LID_TOP), 0.32), ((0.0, -0.38, 0.85), 0.28), ((-0.4, 0.74, 0.7), 0.34), ((-0.72, 0.2, 0.62), 0.28)],
    0: [((-0.30, 0.05, 0.2), 0.6), ((0.0, 0.2, 0.3), 0.8), ((*STACK_CENTRE, 0.4), 0.45), ((-0.5, 0.0, 0.3), 0.45), ((0.0, -0.6, 0.15), 0.4)],
}


def build_material(wear, shaded=False, seat=None):
    return concrete.build_material(wear, shaded, seat, SOOT_POINT, SCORCH_FANS, WRECK_TEAM_FLOOR)
