"""Procedural cast-concrete paint for the yard high poly (bake source only).

The concrete layers are slab_works_paint's; the soot point (the lantern), the scorch fans and the wreck TEAM grey (scorched to 0.65 of
the concrete luminance, not the lighter default) are the yard's own.
"""

import slab_works_paint as concrete
from yard_states import LANTERN_CENTRE, LANTERN_TOP

SOOT_POINT = (*LANTERN_CENTRE, LANTERN_TOP)
WRECK_TEAM_FLOOR, WRECK_TEAM_SCALE = 0.05, 0.65
SCORCH_FANS = {
    100: [],
    60: [((*LANTERN_CENTRE, LANTERN_TOP - 0.05), 0.20), ((0.9, -1.1, 0.5), 0.22), ((-0.4, -0.92, 0.9), 0.20)],
    25: [((*LANTERN_CENTRE, LANTERN_TOP - 0.05), 0.32), ((0.0, -0.92, 0.95), 0.28), ((-0.92, 0.3, 0.8), 0.34), ((-1.1, 1.1, 0.5), 0.28)],
    0: [((-0.30, 0.05, 0.2), 0.6), ((0.0, 0.2, 0.3), 0.8), ((0.5, 0.5, 0.4), 0.45), ((-0.6, 0.0, 0.3), 0.45), ((0.0, -0.9, 0.15), 0.4)],
}


def build_material(wear, shaded=False, seat=None):
    return concrete.build_material(wear, shaded, seat, SOOT_POINT, SCORCH_FANS, WRECK_TEAM_FLOOR, WRECK_TEAM_SCALE)
