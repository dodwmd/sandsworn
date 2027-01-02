"""UV guard for one yard GLB (structure_uv's, against the committed wear<N>_uv.npy in yard_maps).

The door leaves are at their node pose in the GLB, so they are moved back by the damage table's shift before the comparison.
"""

import os

import structure_uv as guard
import yard_states as layout

MAPS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "yard_maps")


def uv_problems(model):
    return guard.uv_problems(model, MAPS, lambda name: layout.own_shift(model.wear, name) if name in layout.DOOR_LEAVES else (0.0, 0.0, 0.0))
