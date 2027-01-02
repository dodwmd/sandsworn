"""Value split of a GLB as the RTS camera sees it: albedo luminance of every covered pixel, 8 azimuths, 1920 x 1080.

Each pixel takes the nearest triangle and the base colour texel at its barycentric UV (glTF convention, v down). Used to compare
the share of dark pixels of the Tessarine harvester with the Meridian harvester (chapter 11 section 3: the two houses never
share a mid-value silhouette mass).
"""

import numpy as np

import meridian_bulwark_tank_check as kit
import tess_harvester_maps_check as maps
import tess_harvester_value_check as value

DARK_MAX = value.DARK_MAX
LIGHT_MIN = value.LIGHT_MIN


def textured_triangles(glb):
    """World triangles (n, 3, 3) and their UV corners (n, 3, 2) over every mesh node."""
    tris, uvs = [], []
    for index in glb.mesh_nodes():
        prim = glb.doc["meshes"][glb.nodes[index]["mesh"]]["primitives"][0]
        order = glb.accessor(prim["indices"]).reshape(-1, 3)
        uvs.append(glb.accessor(prim["attributes"]["TEXCOORD_0"])[order])
        tris.append(kit.world_triangles(glb, index))
    return np.concatenate(tris), np.concatenate(uvs)


def texel_luminance(image):
    return maps.luminance(maps.srgb_to_linear(image))


def raster_luminance(triangles, uvs, luminance_map, azimuth):
    """Albedo luminance of every covered pixel of one view."""
    width, height = kit.RTS_SIZE
    px, py, depth = (a.reshape(-1, 3) for a in kit.camera_pixels(triangles.reshape(-1, 3), azimuth))
    nearest = np.full((height, width), np.inf)
    lum = np.full((height, width), np.nan)
    for k in range(len(px)):
        x0, x1 = int(np.floor(px[k].min())), int(np.ceil(px[k].max()))
        y0, y1 = int(np.floor(py[k].min())), int(np.ceil(py[k].max()))
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        det = (px[k, 1] - px[k, 0]) * (py[k, 2] - py[k, 0]) - (px[k, 2] - px[k, 0]) * (py[k, 1] - py[k, 0])
        if abs(det) < 1e-9:
            continue
        u = ((gx - px[k, 0]) * (py[k, 2] - py[k, 0]) - (px[k, 2] - px[k, 0]) * (gy - py[k, 0])) / det
        v = ((px[k, 1] - px[k, 0]) * (gy - py[k, 0]) - (gx - px[k, 0]) * (py[k, 1] - py[k, 0])) / det
        inside = (u >= 0) & (v >= 0) & (u + v <= 1)
        z = depth[k, 0] + u * (depth[k, 1] - depth[k, 0]) + v * (depth[k, 2] - depth[k, 0])
        window = (slice(y0, y1 + 1), slice(x0, x1 + 1))
        closer = inside & (z < nearest[window])
        texel = (uvs[k, 0] * (1 - u - v)[..., None] + uvs[k, 1] * u[..., None] + uvs[k, 2] * v[..., None]) * maps.MAP_SIZE
        cols = np.clip(texel[..., 0].astype(int), 0, maps.MAP_SIZE - 1)
        rows = np.clip(texel[..., 1].astype(int), 0, maps.MAP_SIZE - 1)
        nearest[window] = np.where(closer, z, nearest[window])
        lum[window] = np.where(closer, luminance_map[rows, cols], lum[window])
    return lum[np.isfinite(nearest)]


def pixel_shares(glb):
    """(light share, dark share) of the covered pixels per azimuth, as {azimuth: (light, dark)}."""
    triangles, uvs = textured_triangles(glb)
    luminance_map = texel_luminance(maps.Maps(glb).base_colour())
    out = {}
    for azimuth in kit.AZIMUTHS:
        lum = raster_luminance(triangles, uvs, luminance_map, azimuth)
        out[azimuth] = (float((lum >= LIGHT_MIN).mean()), float((lum < DARK_MAX).mean()))
    return out


def mean_shares(shares):
    light, dark = np.mean(list(shares.values()), axis=0)
    return float(light), float(dark)
