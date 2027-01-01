"""Procedural cast-concrete paint for the factory high poly (bake source only).

The concrete layers are slab_works_paint's; only the soot point and the scorch fans are the factory's own.
"""

import slab_works_paint as concrete
from factory_states import STACK_CENTRE, STACK_TOP

SOOT_POINT = (*STACK_CENTRE, STACK_TOP)
SCORCH_FANS = {
    100: [],
    60: [((*STACK_CENTRE, STACK_TOP - 0.08), 0.22), ((-0.62, -0.46, 0.62), 0.24), ((1.08, -0.10, 0.62), 0.20)],
    25: [((*STACK_CENTRE, STACK_TOP - 0.16), 0.34), ((0.0, -0.46, 0.85), 0.30), ((-0.62, 0.64, 0.7), 0.36), ((-0.95, 0.1, 0.62), 0.30)],
    0: [((0.0, 0.1, 0.4), 0.9), ((*STACK_CENTRE, 0.5), 0.5), ((-0.8, 0.0, 0.4), 0.5), ((0.0, -0.6, 0.2), 0.4)],
}


def build_material(wear, shaded=False, seat=None):
    return concrete.build_material(wear, shaded, seat, SOOT_POINT, SCORCH_FANS)
