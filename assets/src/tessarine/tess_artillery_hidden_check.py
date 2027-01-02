"""Hidden-patch faces of the Tessarine artillery: every triangle on the shared hidden texel patch must be out of every RTS view.

The patch carries neutral grey, so a face that a camera reaches would show it. The area the patch triangles show is measured in
parallel views from 16 azimuths at 4 to 15 degrees (the grazing elevations, where undersides and inner faces peek out below a low
horizon) and at the game camera's 30 and 45 degrees, each rastered against the whole model so nearer faces occlude
(tess_infantry_visible.view_area). The largest area any single view shows must be zero.
"""

import numpy as np

import tess_harvester_islands as islands
import tess_harvester_pixel_check as pixels
import tess_infantry_visible as visible

AREA_MAX = 1e-9  # tile^2, float noise only
ELEVATIONS = (4, 6, 8, 10, 12, 15, 30, 45)


def directions():
    for elevation in np.radians(ELEVATIONS):
        for angle in np.arange(visible.AZIMUTHS) * 2 * np.pi / visible.AZIMUTHS:
            yield -np.array([np.cos(elevation) * np.cos(angle), np.cos(elevation) * np.sin(angle), np.sin(elevation)])


def hidden_visible_area(glb):
    """Largest area, over the views, that the triangles whose UV corners all lie on the hidden patch show to one view."""
    triangles, uvs = pixels.textured_triangles(glb)
    on_patch = islands.in_hidden_patch(uvs)
    normals = visible.unit_normals(triangles)
    return max(float(visible.view_area(triangles, normals, direction)[on_patch].sum()) for direction in directions())
