"""UV guard for one yard GLB (the comparison is structure_uv's): the door leaves are moved back by the damage table's shift.

The committed wear<N>_uv.npy holds the leaves at rest; the GLB carries their shift as the node transform.
"""

import os

import numpy as np

import structure_uv as guard
import yard_states as layout

HERE = os.path.dirname(os.path.abspath(__file__))
MAPS = os.path.join(HERE, "yard_maps")


def rest_points(model, name):
    shift = np.array(layout.own_shift(model.wear, name)) if name in layout.DOOR_LEAVES else np.zeros(3)
    return model.verts(name) - shift


def uv_problems(model):
    return guard.uv_problems(model, MAPS, rest_points)
