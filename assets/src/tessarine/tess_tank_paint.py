"""Procedural weathered-cloth shader for the Tessarine medium tank high poly (bake source only).

The layers are the harvester's (tess_harvester_paint.Layers): canvas weave and tonal patches, rust on iron, scorch fans, drifted
sand, salt bloom at the seams, TEAM faces as luminance-only grey (scorched dark grey at the wreck). The scorch fans and the iron
dust are the tank's own: the fans sit over the engine deck, the canopy, the bogies and the bedrolls, and the dark frame takes no
dust (the harvester's is 20%) so that its albedo before AO stays under the chapter 11 frame limit of 0.07.
"""

import bpy

import tess_harvester_paint as base
from harvester_paint import Graph

SCORCH_FANS = {
    100: [],
    60: [((0.0, -0.45, 0.52), 0.17), ((0.30, 0.30, 0.42), 0.16)],
    25: [((0.0, -0.40, 0.56), 0.32), ((-0.30, 0.0, 0.50), 0.28), ((0.40, -0.45, 0.40), 0.24), ((0.0, 0.50, 0.30), 0.22)],
    0: [((0.0, -0.40, 0.56), 0.55), ((0.0, 0.10, 0.45), 0.55), ((0.0, 0.55, 0.30), 0.50), ((0.43, 0.40, 0.14), 0.40), ((-0.43, -0.40, 0.14), 0.40)],
}
IRON_DUST = 0.0


class TankLayers(base.Layers):
    def fans(self):
        return SCORCH_FANS[self.wear]

    def iron_dust(self):
        return IRON_DUST


def build_material(wear, shaded=False, seat=None):
    mat = bpy.data.materials.new("medium_tank_tess_paint")
    mat.use_nodes = True
    mat.node_tree.nodes.clear()
    g = Graph(mat.node_tree)
    layers = TankLayers(g, wear)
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
