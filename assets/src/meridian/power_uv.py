"""UV guard for one power plant GLB (structure_uv's, against the committed wear<N>_uv.npy in power_maps).

Nothing is node-animated, so the GLB corners are compared where they stand.
"""

import os

import structure_uv as guard

MAPS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "power_maps")


def uv_problems(model):
    return guard.uv_problems(model, MAPS)
