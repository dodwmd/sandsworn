"""Procedural weathered-cloth shader for the Tessarine scout buggy high poly (bake source only).

The layers are the harvester's (tess_harvester_paint.Layers): canvas weave and tonal patches, rust on iron, scorch fans, drifted
sand, salt bloom at the seams, TEAM faces as luminance-only grey (scorched dark grey at the wreck). The scorch fans are the
buggy's own: over the bonnet and gun, the rear tank and the seat at wear 60 and 25, and over every tyre and stub at the wreck. The
dark frame takes no dust (the harvester's is 20%) so that its albedo before AO stays under the chapter 11 frame limit of 0.07.
"""

import bpy

import tess_harvester_paint as base
import tess_palette as pal
from harvester_paint import Graph, lin

SCORCH_FANS = {
    100: [],
    60: [((0.0, 0.43, 0.42), 0.16), ((0.0, 0.30, 0.45), 0.12)],
    25: [((0.0, 0.26, 0.47), 0.10), ((0.0, -0.42, 0.45), 0.22), ((0.0, 0.03, 0.34), 0.20), ((0.305, -0.30, 0.17), 0.20)],
    0: [
        ((0.0, 0.40, 0.42), 0.40), ((0.0, -0.20, 0.42), 0.40), ((-0.305, 0.30, 0.17), 0.36), ((0.305, -0.30, 0.17), 0.36),
        ((0.0, 0.0, 0.40), 0.55), ((0.0, -0.40, 0.45), 0.35),
    ],
}
IRON_DUST = 0.0


RUST_GAIN = 0.1


class BuggyLayers(base.Layers):
    def rust_and_soot(self):
        """The harvester's rust on iron and salt bloom on cloth, with the rust streaks held to RUST_GAIN of theirs so the frame stays dark."""
        g = self.g
        streak = g.ramp(self.streak, 0.50, 0.64)
        amount = g.math("MULTIPLY", g.math("MULTIPLY", streak, self.is_iron), self.strength * 1.3 * RUST_GAIN, clamp=True)
        self.blend(amount, (*lin(pal.HEX[pal.RUST]), 1.0), 0.86, 0.0)
        salt = g.math("MULTIPLY", g.ramp(self.fine, 0.6, 0.75), g.math("MULTIPLY", self.is_cloth, 0.05 + 0.08 * self.strength))
        self.blend(g.math("MULTIPLY", salt, g.math("SUBTRACT", 1.0, self.is_team)), (*lin(pal.HEX[pal.SALT]), 1.0))

    def fans(self):
        return SCORCH_FANS[self.wear]

    def iron_dust(self):
        return IRON_DUST


def build_material(wear, shaded=False, seat=None):
    mat = bpy.data.materials.new("scout_buggy_tess_paint")
    mat.use_nodes = True
    mat.node_tree.nodes.clear()
    g = Graph(mat.node_tree)
    layers = BuggyLayers(g, wear)
    layers.tonal_patches()
    layers.weave()
    layers.rust_and_soot()
    layers.dust(layers.scorch())
    layers.team_grey()
    if shaded:
        base.finish_shaded(g, layers, seat)
    else:
        base.finish_baked(g, layers)
    return mat
