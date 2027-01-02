"""Chapter 11 section 3 value split of the Tessarine artillery, measured on the base albedo before the 45% AO multiply.

The pre-AO albedo and the visible-surface sampling are the lifter's (tess_lifter_value: the AO multiply is undone on the encoded
texel, then decoded to Rec. 709 luminance); this module adds the RTS camera reading, each covered pixel of the 1920 x 1080 view at
22 tiles over 8 azimuths taking the albedo at its UV.
"""

import numpy as np

import meridian_bulwark_tank_check as kit
import tess_harvester_pixel_check as pixels
import tess_lifter_value as surface

LIGHT_MIN, DARK_MAX, MID = surface.LIGHT_MIN, surface.DARK_MAX, surface.MID
LIGHT_SHARE_MIN, MID_SHARE_MAX = surface.LIGHT_SHARE_MIN, surface.MID_SHARE_MAX
mean_luminance = surface.node_mean_luminance


def surface_shares(glb, count_team=True):
    """(light, mid, dark) area shares of the visible surface, with or without the TEAM triangles."""
    return surface.area_shares(glb)["all" if count_team else "without TEAM"]


def camera_shares(glb):
    """(light, mid, dark) pixel shares of the RTS view at 22 tiles, mean over the 8 azimuths."""
    triangles, uvs = pixels.textured_triangles(glb)
    luminance_map = surface.albedo_before_ao(glb)
    per_view = []
    for azimuth in kit.AZIMUTHS:
        lum = pixels.raster_luminance(triangles, uvs, luminance_map, azimuth)
        per_view.append(surface.shares(lum, np.ones(len(lum))))
    return tuple(float(v) for v in np.mean(per_view, axis=0))
