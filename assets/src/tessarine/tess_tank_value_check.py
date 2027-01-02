"""Chapter 11 section 3 value split of the Tessarine medium tank, measured on the base albedo before the 45% AO multiply.

The shipped base map keeps the chapter 20 AO multiply and the ORM map carries the occlusion, so the pre-AO albedo is rebuilt on the
encoded texel (tess_tank_maps_check.albedo_before_ao) and only then decoded to linear Rec. 709 luminance. Two measures, both over
the wear states the rule gates:
  - surface: every visible triangle (not on the shared hidden patch, normal z above -0.2) sampled at its centroid, weighted by
    its world area, with TEAM triangles counted and with them left out;
  - RTS camera: the covered pixels of the 1920 x 1080 view at 22 tiles over 8 azimuths, each pixel the albedo at its UV.
"""

import numpy as np

import meridian_bulwark_tank_check as kit
import tess_harvester_islands as islands
import tess_harvester_maps_check as maps
import tess_harvester_pixel_check as pixels
import tess_harvester_value_check as value
import tess_tank_maps_check as tank_maps

LIGHT_MIN, DARK_MAX, MID = value.LIGHT_MIN, value.DARK_MAX, value.MID
LIGHT_SHARE_MIN, MID_SHARE_MAX = value.LIGHT_SHARE_MIN, value.MID_SHARE_MAX


def node_samples(glb, index, image):
    """(luminance, area, is TEAM) of every visible triangle of one mesh node."""
    prim = glb.doc["meshes"][glb.nodes[index]["mesh"]]["primitives"][0]
    order = glb.accessor(prim["indices"]).reshape(-1, 3)
    uv = glb.accessor(prim["attributes"]["TEXCOORD_0"])[order]
    red = glb.accessor(prim["attributes"]["COLOR_0"])[:, 0][order]
    triangles = kit.world_triangles(glb, index)
    visible = ~islands.in_hidden_patch(uv) & value.faces_up(triangles)
    centre = uv.mean(axis=1) * maps.MAP_SIZE
    cols = np.clip(centre[:, 0].astype(int), 0, maps.MAP_SIZE - 1)
    rows = np.clip(centre[:, 1].astype(int), 0, maps.MAP_SIZE - 1)
    lum = maps.luminance(maps.srgb_to_linear(image[rows, cols]))
    return lum[visible], value.triangle_area(triangles)[visible], (red > 0.5).all(axis=1)[visible]


def surface_samples(glb, names=None):
    image = tank_maps.albedo_before_ao(glb)
    indices = glb.mesh_nodes() if names is None else [glb.named(n) for n in names if glb.has(n)]
    samples = [node_samples(glb, index, image) for index in indices]
    return tuple(np.concatenate([s[k] for s in samples]) for k in range(3))


def shares(lum, area):
    total = area.sum()
    light = area[lum >= LIGHT_MIN].sum() / total
    mid = area[(lum >= MID[0]) & (lum <= MID[1])].sum() / total
    dark = area[lum < DARK_MAX].sum() / total
    return float(light), float(mid), float(dark)


def surface_shares(glb, count_team=True):
    """(light, mid, dark) area shares of the visible surface, with or without the TEAM triangles."""
    lum, area, team = surface_samples(glb)
    keep = np.ones(len(lum), bool) if count_team else ~team
    return shares(lum[keep], area[keep])


def mean_luminance(glb, names):
    """Area-weighted mean pre-AO albedo luminance of the visible triangles of the named nodes."""
    lum, area, _ = surface_samples(glb, names)
    return float((lum * area).sum() / area.sum())


def camera_shares(glb):
    """(light, mid, dark) pixel shares of the RTS view at 22 tiles, mean over the 8 azimuths."""
    triangles, uvs = pixels.textured_triangles(glb)
    luminance_map = maps.luminance(maps.srgb_to_linear(tank_maps.albedo_before_ao(glb)))
    per_view = []
    for azimuth in kit.AZIMUTHS:
        lum = pixels.raster_luminance(triangles, uvs, luminance_map, azimuth)
        per_view.append(shares(lum, np.ones(len(lum))))
    return tuple(float(v) for v in np.mean(per_view, axis=0))
