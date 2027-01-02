"""Atlas layout constants for the cloth models (no Blender imports): where the shared hidden-face patches sit.

Visible islands are scaled by VISIBLE_SCALE to leave the top-right strip free; every hidden polygon takes its corners from one
PATCH_SIZE square, the TEAM underside one separate from the rest (chapter 11 section 2). tess_uv writes the layout, and the map
checks skip the patch texels, because nothing at the RTS camera samples them.
"""

VISIBLE_SCALE = 0.94
PATCH_SIZE = 0.022
PATCH_ORIGIN = {False: (0.950, 0.950), True: (0.975, 0.950)}
