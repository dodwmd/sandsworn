"""Salt white share of the Tessarine medium tank's baked albedo (chapter 11 section 3: seam tape and hatch numerals only, at most 3%).

A texel outside the TEAM zone is salt when its pre-AO colour is nearest to the salt swatch among the palette colours (CIE Lab
distance); TEAM texels count as not salt and stay in the denominator. The share is read two ways, both over the wear states the
rule gates: the camera-visible surface (tess_infantry_visible weights, each triangle's share being the salt share of the texels its
UV triangle covers) and the covered pixels of the RTS view at 22 tiles over 8 azimuths.
"""

import numpy as np

import meridian_bulwark_tank_check as kit
import tess_color as color
import tess_harvester_maps_check as maps
import tess_harvester_pixel_check as pixels
import tess_infantry_visible as visible
import tess_palette as pal
import tess_tank_maps_check as tank_maps

SALT_SHARE_MAX = 0.03
PALETTE = list(pal.HEX)
PALETTE_LAB = color.to_lab(np.array([pal.hex_rgb(pal.HEX[region]) for region in PALETTE]))


def nearest_is_salt(rgb):
    """Per texel of an (h, w, 3) sRGB image: whether the salt swatch is the nearest palette colour."""
    distance = np.linalg.norm(color.to_lab(rgb)[..., None, :] - PALETTE_LAB, axis=-1)
    return np.array(PALETTE)[distance.argmin(axis=-1)] == pal.SALT


def salt_image(glb):
    """(512, 512) 1.0 on salt texels outside the TEAM zone, else 0.0."""
    team_zone = maps.node_texels(glb, [glb.nodes[i]["name"] for i in glb.mesh_nodes()], team=True)
    return (nearest_is_salt(tank_maps.albedo_before_ao(glb)) & ~team_zone).astype(float)


def covered_texels(corners):
    """Texel centres (n, 2) inside one UV triangle given in texels; the centroid when it covers none."""
    low, high = np.floor(corners.min(axis=0)).astype(int), np.ceil(corners.max(axis=0)).astype(int)
    cols, rows = np.meshgrid(np.arange(low[0], high[0] + 1), np.arange(low[1], high[1] + 1))
    centres = np.stack([cols.ravel(), rows.ravel()], axis=1) + 0.5
    a, b, c = corners
    inverse = np.linalg.pinv(np.stack([b - a, c - a], axis=1))
    weights = (centres - a) @ inverse.T
    inside = (weights >= 0).all(axis=1) & (weights.sum(axis=1) <= 1)
    return centres[inside] if inside.any() else corners.mean(axis=0, keepdims=True)


def triangle_salt_share(corners, image):
    texels = np.clip(covered_texels(corners).astype(int), 0, maps.MAP_SIZE - 1)
    return float(image[texels[:, 1], texels[:, 0]].mean())


def surface_share(triangles, uvs, image):
    """Share of the camera-visible surface area that lies on salt texels, each triangle read over the texels it covers."""
    weights = visible.visible_area(triangles)
    shares = np.array([triangle_salt_share(corners * maps.MAP_SIZE, image) if weight > 0 else 0.0 for corners, weight in zip(uvs, weights)])
    return float((weights * shares).sum() / weights.sum())


def camera_share(triangles, uvs, image):
    """Share of the covered RTS pixels that show salt, mean over the 8 azimuths."""
    return float(np.mean([pixels.raster_luminance(triangles, uvs, image, azimuth).mean() for azimuth in kit.AZIMUTHS]))


def salt_shares(glb):
    """{"surface": share, "pixels": share}."""
    triangles, uvs = pixels.textured_triangles(glb)
    image = salt_image(glb)
    return {"surface": surface_share(triangles, uvs, image), "pixels": camera_share(triangles, uvs, image)}
