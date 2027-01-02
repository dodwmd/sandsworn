"""Procedural cast-concrete paint for the refinery high poly (bake source only).

The concrete layers are slab_works_paint's; only the soot point and the scorch fans are the refinery's own.
"""

import slab_works_paint as concrete
from refinery_states import STACK_CENTRE, STACK_TOP

SOOT_POINT = (*STACK_CENTRE, STACK_TOP)
SCORCH_FANS = {
    100: [],
    60: [((*STACK_CENTRE, STACK_TOP - 0.08), 0.22), ((1.16, 0.0, 0.95), 0.24), ((-0.55, -0.5, 0.6), 0.20)],
    25: [((*STACK_CENTRE, STACK_TOP - 0.16), 0.30), ((-0.3, 0.55, 0.5), 0.34), ((0.25, 0.0, 0.8), 0.30), ((-0.88, 0.0, 1.0), 0.30)],
    0: [((-0.3, 0.0, 0.3), 0.9), ((0.2, 0.0, 0.3), 0.5), ((-0.88, 0.0, 0.5), 0.5), ((-0.7, -0.55, 0.25), 0.4)],
}


def build_material(wear, shaded=False, seat=None):
    return concrete.build_material(wear, shaded, seat, SOOT_POINT, SCORCH_FANS)
