"""The Tessarine harvester's cloth, spar and TEAM-grey shader with the scorch fans placed over the lifter.

The harvester fans sit at harvester-space coordinates and miss a 1.8 wide flier, so at the wreck part of the ring guards kept
unscorched canvas. Only the fan centres differ: the layer stack, the TEAM grey and the bake sockets are the harvester's.
"""

import bpy

import tess_harvester_paint as base
from harvester_paint import Graph, lin
import tess_palette as pal

FRONT, REAR = 0.3, -0.38
FANS = {
    100: [],
    60: [((0.45, REAR, 0.40), 0.16)],
    25: [((-0.54, FRONT, 0.40), 0.42), ((0.0, 0.0, 0.40), 0.30), ((0.45, REAR, 0.40), 0.30), ((0.54, FRONT, 0.40), 0.22)],
    0: [((-0.54, FRONT, 0.40), 1.2), ((0.54, FRONT, 0.40), 1.2), ((-0.45, REAR, 0.40), 1.2), ((0.45, REAR, 0.40), 1.2), ((0.0, 0.2, 0.40), 1.2), ((0.0, -0.5, 0.40), 1.2)],
}


class LifterLayers(base.Layers):
    def scorch(self):
        g = self.g
        total = 0.0
        for centre, radius in FANS[self.wear]:
            d = g.dist_to(self.pos, centre)
            wobble = g.math("MULTIPLY", g.math("SUBTRACT", self.mid, 0.5), 0.5)
            fan = g.math("SUBTRACT", 1.0, g.ramp(g.math("ADD", d, wobble), radius * 0.35, radius))
            total = fan if total == 0.0 else g.math("MAXIMUM", total, fan)
        if total == 0.0:
            return total
        plain = g.math("SUBTRACT", 1.0, self.is_team)
        self.blend(g.math("MULTIPLY", g.math("MULTIPLY", total, plain), 0.92), (*lin(pal.HEX[pal.SCORCH]), 1.0), 0.92, 0.0)
        return total


def build_material(wear):
    mat = bpy.data.materials.new("lifter_tess_paint")
    mat.use_nodes = True
    mat.node_tree.nodes.clear()
    g = Graph(mat.node_tree)
    layers = LifterLayers(g, wear)
    layers.tonal_patches()
    layers.weave()
    layers.rust_and_soot()
    layers.dust(layers.scorch())
    layers.team_grey()
    base.finish_baked(g, layers)
    return mat
