"""Chapter 11 T2 void of the Tessarine scout buggy GLBs, measured on the side view.

The raster and flood-fill helpers are the harvester's (tess_harvester_side_check); this module names the buggy's wheels: the void
under the chassis is taken between the rear and front wheel centres, below the lowest non-wheel member of each column.
"""

import numpy as np

import tess_buggy_states as states
import tess_harvester_side_check as side

WHEEL_PREFIX = states.PREFIX + "wheel_"
REAR_CONTACT, FRONT_CONTACT = WHEEL_PREFIX + "BL", WHEEL_PREFIX + "FL"


def contact_columns(glb, lo, shape):
    centres = [glb.world_vertices(glb.named(name))[:, 1].mean() for name in (REAR_CONTACT, FRONT_CONTACT)]
    first, last = (int((c - lo[0]) / side.CELL) for c in centres)
    return max(first, 0), min(last, shape[1] - 1)


def side_void(glb):
    """(total, enclosed, under chassis) shares of the bounding rectangle."""
    groups = {i: side.side_triangles(glb, i) for i in glb.mesh_nodes()}
    every = np.concatenate(list(groups.values()))
    lo, hi = every[..., :2].reshape(-1, 2).min(axis=0), every[..., :2].reshape(-1, 2).max(axis=0)
    shape = (int(np.ceil((hi[1] - lo[1]) / side.CELL)) + 1, int(np.ceil((hi[0] - lo[0]) / side.CELL)) + 1)
    covered = side.rasterise(every, lo, shape)
    frame = [t for i, t in groups.items() if not glb.nodes[i]["name"].startswith(WHEEL_PREFIX)]
    frame_covered = side.rasterise(np.concatenate(frame), lo, shape)
    enclosed = ~covered & ~side.border_background(covered)
    under = side.under_chassis(covered, frame_covered, contact_columns(glb, lo, shape))
    return tuple(float(x.sum() / covered.size) for x in (enclosed | under, enclosed, under))

