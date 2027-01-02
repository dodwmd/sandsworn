"""The Tessarine harvester's cloth, spar and TEAM-grey shader with the scorch fans placed over the lifter.

The harvester fans sit at harvester-space coordinates and miss a 1.8 wide flier, so at the wreck part of the ring guards kept
unscorched canvas. Only the fan centres differ (tess_lifter_states.SCORCH_FANS): the layer stack, the TEAM grey and the bake sockets are the harvester's.
"""

import bpy

import tess_harvester_paint as base
import tess_lifter_states as states
from harvester_paint import Graph


class LifterLayers(base.Layers):
    def fans(self):
        return states.SCORCH_FANS[self.wear]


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
