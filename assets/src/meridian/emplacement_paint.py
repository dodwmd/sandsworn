"""Procedural cast-concrete paint for the emplacement high poly (bake source only).

The concrete layers are slab_works_paint's; the soot point (the muzzle), the scorch fans and the wreck TEAM grey (scorched to 0.56 of
the concrete luminance) are the emplacement's own.
"""

import slab_works_paint as concrete
import emplacement_states as layout

SOOT_POINT = (0.0, layout.BARREL_MUZZLE, layout.BARREL_AXIS_Z)
WRECK_TEAM_FLOOR, WRECK_TEAM_SCALE = 0.05, 0.56
SCORCH_FANS = {
    100: [],
    60: [((0.0, layout.BARREL_MUZZLE - 0.05, layout.BARREL_AXIS_Z), 0.12), ((-0.30, -0.25, 0.6), 0.14)],
    25: [((0.0, layout.BARREL_MUZZLE - 0.05, layout.BARREL_AXIS_Z), 0.18), ((0.26, 0.05, 0.8), 0.20), ((-0.2, 0.28, 0.55), 0.22), ((0.0, -0.3, 1.0), 0.16)],
    0: [((0.0, 0.0, 0.66), 0.4), ((0.2, 0.2, 0.5), 0.3), ((-0.2, -0.2, 0.5), 0.3), ((0.0, 0.3, 0.3), 0.3)],
}


def build_material(wear, shaded=False, seat=None):
    return concrete.build_material(wear, shaded, seat, SOOT_POINT, SCORCH_FANS, WRECK_TEAM_FLOOR, WRECK_TEAM_SCALE)
