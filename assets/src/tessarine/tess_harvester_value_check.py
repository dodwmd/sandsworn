"""Chapter 11 section 3 value split of the baked Tessarine harvester, weighted by surface area.

Every visible triangle of a GLB is sampled at its centroid in the base colour map and weighted by its world area. Visible means
not on the shared hidden-face patch and not facing down (normal z above -0.2, the convention of chapter 00 2.3 for the TEAM
area share). Relative luminance is the linear Rec. 709 luminance of the texel.
"""

import numpy as np

import meridian_bulwark_tank_check as kit
import tess_harvester_islands as islands
import tess_harvester_maps_check as maps

LIGHT_MIN = 0.35
DARK_MAX = 0.07
MID = (0.10, 0.30)
LIGHT_SHARE_MIN = 0.40
MID_SHARE_MAX = 0.25


FACING_DOWN = -0.2


def triangle_normals(triangles):
    return np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])


def triangle_area(triangles):
    return 0.5 * np.linalg.norm(triangle_normals(triangles), axis=1)


def faces_up(triangles):
    normals = triangle_normals(triangles)
    return normals[:, 2] / np.maximum(np.linalg.norm(normals, axis=1), 1e-12) > FACING_DOWN


def node_samples(glb, index, image):
    """(luminance, area) of every visible triangle of one mesh node."""
    prim = glb.doc["meshes"][glb.nodes[index]["mesh"]]["primitives"][0]
    order = glb.accessor(prim["indices"]).reshape(-1, 3)
    uv = glb.accessor(prim["attributes"]["TEXCOORD_0"])[order]
    triangles = kit.world_triangles(glb, index)
    visible = ~islands.in_hidden_patch(uv) & faces_up(triangles)
    centre = uv.mean(axis=1) * maps.MAP_SIZE
    cols = np.clip(centre[:, 0].astype(int), 0, maps.MAP_SIZE - 1)
    rows = np.clip(centre[:, 1].astype(int), 0, maps.MAP_SIZE - 1)
    lum = maps.luminance(maps.srgb_to_linear(image[rows, cols]))
    return lum[visible], triangle_area(triangles)[visible]


def surface_luminance(glb):
    image = maps.Maps(glb).base_colour()
    samples = [node_samples(glb, index, image) for index in glb.mesh_nodes()]
    return np.concatenate([s[0] for s in samples]), np.concatenate([s[1] for s in samples])


def area_shares(glb):
    """(share at or above LIGHT_MIN, share in MID, share under DARK_MAX) of the visible surface."""
    lum, area = surface_luminance(glb)
    total = area.sum()
    light = area[lum >= LIGHT_MIN].sum() / total
    mid = area[(lum >= MID[0]) & (lum <= MID[1])].sum() / total
    dark = area[lum < DARK_MAX].sum() / total
    return float(light), float(mid), float(dark)


def node_mean_luminance(glb, names):
    """Area-weighted mean albedo luminance of the visible triangles of the named nodes."""
    image = maps.Maps(glb).base_colour()
    samples = [node_samples(glb, glb.named(name), image) for name in names if glb.has(name)]
    lum, area = np.concatenate([s[0] for s in samples]), np.concatenate([s[1] for s in samples])
    return float((lum * area).sum() / area.sum())
