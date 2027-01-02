"""Tessarine look for the infantry high poly (bake source only): the figure_paint layers with canvas, hide and spar iron.

docs/art-bible/11-tessarine.md section 3. The cloth, hide and salt tape regions are `soft`: they never chip, spall or rust,
they only gather dust, soot and scorch, and the TEAM zone stays luminance-clean until the wreck scorches its stubs. Spar iron
and steel keep the enamel-free edge wear and rust streaks. Dust is a grey-green within CIEDE2000 3 of the canvas base, so
settled dust never moves the canvas toward sand. The tint range, the TEAM grey clamp and the 45% ambient occlusion of the base
map are the chapter 20 defaults of figure_paint.Look; only the palette, the weathering colours and the wreck TEAM band differ.
"""

import figure_paint as base
import tess_infantry_palette as pal
from harvester_paint import lin
from tess_infantry_data import MODEL

__all__ = ["lin", "build_material", "LOOK"]
PALETTE = {region: (pal.HEX[region], pal.ROUGHNESS[region], pal.METAL.get(region, 0.0)) for region in pal.HEX}
PALETTE[pal.TEAM] = (None, 0.95, 0.0)
MUZZLE = (0.155, 0.24, 0.465)
SCORCH_FANS = {
    MODEL["id"]: {
        100: [],
        60: [((-0.1, -0.12, 0.5), 0.14), ((0.1, 0.1, 0.32), 0.12)],
        25: [((-0.1, -0.12, 0.5), 0.14), ((0.1, 0.1, 0.32), 0.12), ((0.0, 0.1, 0.62), 0.1)],
        0: [((0.0, 0.0, 0.4), 0.4), ((0.0, 0.15, 0.2), 0.3)],
    }
}
LOOK = base.Look(
    palette=PALETTE,
    soft=pal.SOFT,
    glass=None,
    soot_centre={MODEL["id"]: MUZZLE},
    scorch_fans=SCORCH_FANS,
    under=("2A2622", "4A2F26"),
    rust=pal.HEX[pal.RUST],
    frost=(0.30, 0.34, 0.32),
    chip="8E908C",
    dust="939F97",
    dust_shield=0.0,
    ground_dust=0.25,
    team_scorch=0.0,
    team_grey=0.63,
    team_wreck=(0.04, 0.09),
    ceilings=((pal.SPAR, 0.06), (pal.CORD, 0.064)),
)


def build_material(model_id, wear, shaded=False, seat=None):
    return base.build_material(model_id, wear, shaded, seat, LOOK)
