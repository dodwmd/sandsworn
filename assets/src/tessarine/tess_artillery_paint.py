"""Procedural weathered-cloth shader for the Tessarine artillery high poly (bake source only).

The layers are the harvester's (tess_harvester_paint.Layers): canvas weave and tonal patches, rust on iron, scorch fans, drifted
sand, salt bloom at the seams, TEAM faces as luminance-only grey (scorched dark grey at the wreck). The scorch fans and the iron
dust are the artillery's own: the fans sit over the shield, the cradle, the barrel and the bogies, and the dark frame takes no
dust (the harvester's is 20%) so that its albedo before AO stays under the chapter 11 frame limit of 0.07.
"""

import bpy

import tess_harvester_paint as base
from harvester_paint import Graph

SCORCH_FANS = {
    100: [],
    60: [((0.0, -0.45, 0.45), 0.17), ((0.30, 0.20, 0.30), 0.16)],
    25: [((0.0, -0.45, 0.55), 0.32), ((0.0, 0.10, 0.55), 0.26), ((0.40, -0.45, 0.20), 0.24), ((0.0, 0.50, 0.35), 0.22)],
    0: [((0.0, -0.45, 0.55), 0.55), ((0.0, 0.10, 0.55), 0.50), ((0.0, 0.55, 0.40), 0.45), ((0.40, 0.40, 0.14), 0.40), ((-0.40, -0.40, 0.14), 0.40)],
}
IRON_DUST = 0.0
CANVAS_BAKE_LIFT = 1.33


class ArtilleryLayers(base.Layers):
    def fans(self):
        return SCORCH_FANS[self.wear]

    def iron_dust(self):
        return IRON_DUST

    def tonal_patches(self):
        """The harvester's tonal patches with the artillery's own canvas lift: the shipped canvas is the painted canvas times the AO, and this model is more open than the harvester."""
        g = self.g
        tint = g.math("MULTIPLY_ADD", self.mid, 0.16, 0.92)
        lift = g.math("MULTIPLY_ADD", self.is_canvas, CANVAS_BAKE_LIFT - 1.0, 1.0)
        self.colour = g.vmath("MULTIPLY", self.colour, g.math("MULTIPLY", tint, lift)).outputs[0]


def build_material(wear, shaded=False, seat=None):
    mat = bpy.data.materials.new("artillery_tess_paint")
    mat.use_nodes = True
    mat.node_tree.nodes.clear()
    g = Graph(mat.node_tree)
    layers = ArtilleryLayers(g, wear)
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
