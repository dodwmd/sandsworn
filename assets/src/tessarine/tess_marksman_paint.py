"""Tessarine look for the gale marksman high poly (bake source only): the infantry look with the marksman's soot and scorch places.

The palette, soft regions, tint range, TEAM grey clamp, wreck TEAM band, region ceilings and the 45% ambient occlusion are the
Tessarine infantry ones (tess_infantry_paint); only the muzzle soot centre and the scorch fans follow the marksman's parts.
"""

from dataclasses import replace

import figure_paint as base
from tess_infantry_paint import LOOK as INFANTRY_LOOK
from tess_infantry_paint import lin
from tess_infantry_palette import SCORCH
from tess_marksman_data import MODEL

__all__ = ["lin", "build_material", "LOOK"]
MUZZLE = (0.11, 0.395, 0.47)
SCORCH_CEILING = 0.10
SCORCH_FANS = {
    MODEL["id"]: {
        100: [],
        60: [((-0.05, -0.19, 0.3), 0.12), ((0.06, 0.08, 0.5), 0.1)],
        25: [((-0.05, -0.19, 0.3), 0.14), ((0.06, 0.08, 0.5), 0.1), ((0.0, 0.0, 0.68), 0.1)],
        0: [((0.0, 0.0, 0.4), 0.4), ((0.0, 0.15, 0.2), 0.3)],
    }
}
LOOK = replace(INFANTRY_LOOK, soot_centre={MODEL["id"]: MUZZLE}, scorch_fans=SCORCH_FANS, ceilings=(*INFANTRY_LOOK.ceilings, (SCORCH, SCORCH_CEILING)))


def build_material(model_id, wear, shaded=False, seat=None):
    return base.build_material(model_id, wear, shaded, seat, LOOK)
