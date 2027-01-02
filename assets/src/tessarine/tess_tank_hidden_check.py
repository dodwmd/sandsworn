"""Hidden-patch faces of the Tessarine medium tank: every triangle on the shared hidden texel patch must be out of every RTS view.

The patch carries neutral grey, so a face that a camera reaches would show it. The camera-visible area of those triangles
(tess_infantry_visible weights) must be zero.
"""

import tess_harvester_islands as islands
import tess_harvester_pixel_check as pixels
import tess_infantry_visible as visible

AREA_MAX = 1e-9  # tile^2, float noise only


def hidden_visible_area(glb):
    """Camera-visible area of the triangles whose UV corners all lie on the hidden patch."""
    triangles, uvs = pixels.textured_triangles(glb)
    return float(visible.visible_area(triangles)[islands.in_hidden_patch(uvs)].sum())
