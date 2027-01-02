"""Salt white share of the Tessarine lifter (chapter 11 section 3: seam tape and hem only, at most 3%), before AO.

A non-TEAM texel is salt when its pre-AO luminance is at least SALT_LUMINANCE_MIN: the canvas is baked lifted by
CANVAS_BAKE_LIFT and reads about 0.50 to 0.54 before AO, the seam tape and hem 0.75. The share is read over the RTS camera
pixels (mean and worst of 8 azimuths) and over the camera-visible surface area (tess_lifter_value sampling).
"""

import numpy as np

import meridian_bulwark_tank_check as kit
import tess_harvester_maps_check as maps
import tess_harvester_pixel_check as pixels
import tess_lifter_value as value

SALT_SHARE_MAX = 0.03
SALT_LUMINANCE_MIN = 0.55


def pre_ao_rgb(glb):
    occlusion = value.texture(glb, "metallicRoughnessTexture")[..., 0]
    shipped = value.texture(glb, "baseColorTexture")
    return np.clip(shipped / (1.0 - value.AO_STRENGTH * (1.0 - occlusion))[..., None], 0.0, 1.0)


def salt_image(glb):
    """(512, 512) 1.0 on salt texels outside the TEAM zone."""
    names = [glb.nodes[i]["name"] for i in glb.mesh_nodes()]
    bright = maps.luminance(maps.srgb_to_linear(pre_ao_rgb(glb))) >= SALT_LUMINANCE_MIN
    return (bright & ~maps.node_texels(glb, names, team=True)).astype(float)


def pixel_shares(glb, image):
    triangles, uvs = pixels.textured_triangles(glb)
    shares = [float((pixels.raster_luminance(triangles, uvs, image, azimuth) > 0.5).mean()) for azimuth in kit.AZIMUTHS]
    return float(np.mean(shares)), max(shares)


def area_share(glb, image):
    samples = [value.node_samples(glb, index, image) for index in glb.mesh_nodes()]
    lum, area = (np.concatenate([s[k] for s in samples]) for k in (0, 1))
    return float(area[lum > 0.5].sum() / area.sum())


def salt_shares(glb):
    """{label: share}: RTS pixels (mean and worst of 8 azimuths) and the visible area."""
    image = salt_image(glb)
    mean, worst = pixel_shares(glb, image)
    return {"RTS pixel mean": mean, "RTS pixel worst azimuth": worst, "visible area": area_share(glb, image)}


def salt_problems(shares):
    return [f"{label} {100 * share:.1f}%" for label, share in shares.items() if share > SALT_SHARE_MAX]
