"""Chapter 11 T2 void of the Tessarine artillery GLB, measured on the side view.

The void counts background only where it is enclosed by the silhouette (not reachable from the border of the bounding rectangle)
or under the chassis between the two outer ground contacts (below the lowest non-bogie member of each column). Outside-the-outline
space and the space above the hull do not count. The share is taken over the bounding rectangle. The raster helpers are the
harvester's (tess_harvester_side_check); the contacts here are the outer wheel centres of the rear and front bogies.
"""

import numpy as np

import tess_harvester_side_check as side
import tess_artillery_states as states

TRACK_PREFIX = states.PREFIX + "track_"
REAR_BOGIE, FRONT_BOGIE = TRACK_PREFIX + "BL", TRACK_PREFIX + "FL"


def contact_columns(glb, lo, shape):
    """Column range between the outer wheel centres of the rear and front bogies."""
    rear = glb.world_vertices(glb.named(REAR_BOGIE))[:, 1].min() + states.POD_R
    front = glb.world_vertices(glb.named(FRONT_BOGIE))[:, 1].max() - states.POD_R
    first, last = (int((c - lo[0]) / side.CELL) for c in (rear, front))
    return max(first, 0), min(last, shape[1] - 1)


def side_void(glb):
    """(total, enclosed, under chassis) shares of the bounding rectangle."""
    groups = {i: side.side_triangles(glb, i) for i in glb.mesh_nodes()}
    every = np.concatenate(list(groups.values()))
    lo, hi = every[..., :2].reshape(-1, 2).min(axis=0), every[..., :2].reshape(-1, 2).max(axis=0)
    shape = (int(np.ceil((hi[1] - lo[1]) / side.CELL)) + 1, int(np.ceil((hi[0] - lo[0]) / side.CELL)) + 1)
    covered = side.rasterise(every, lo, shape)
    frame = [t for i, t in groups.items() if not glb.nodes[i]["name"].startswith(TRACK_PREFIX)]
    frame_covered = side.rasterise(np.concatenate(frame), lo, shape)
    enclosed = ~covered & ~side.border_background(covered)
    under = side.under_chassis(covered, frame_covered, contact_columns(glb, lo, shape))
    return tuple(float(x.sum() / covered.size) for x in (enclosed | under, enclosed, under))
