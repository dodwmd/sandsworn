"""Chapter 11 section 3 value split of the Tessarine lifter, measured on the base albedo before the 45% AO multiply.

Owner decision (recorded in chapter 11 section 3): the bake multiplies the sRGB-encoded base texel by 1 - 0.45 x (1 - occlusion)
(structure_bake.pack), so the pre-AO texel is the shipped texel divided by that factor, in the encoded space, and only then
decoded to linear for Rec. 709 relative luminance. Every visible triangle (not on the shared hidden patch, normal z above -0.2)
is sampled on a fixed barycentric grid and weighted by its world area. Shares are reported for the whole visible surface and
without the TEAM triangles, so both readings of the open TEAM-area question are gated.
"""

import numpy as np

import meridian_bulwark_tank_check as kit
import tess_harvester_islands as islands
import tess_harvester_maps_check as maps
import tess_harvester_value_check as value

AO_STRENGTH = 0.45
GRID = 6
LIGHT_MIN, MID, DARK_MAX = value.LIGHT_MIN, value.MID, value.DARK_MAX
LIGHT_SHARE_MIN, MID_SHARE_MAX = value.LIGHT_SHARE_MIN, value.MID_SHARE_MAX


def texture(glb, slot):
    """(512, 512, 3) floats 0..1 of the decoded PNG of a material texture slot."""
    doc = glb.doc
    index = doc["materials"][0]["pbrMetallicRoughness"][slot]["index"]
    view = doc["bufferViews"][doc["images"][doc["textures"][index]["source"]]["bufferView"]]
    start = view.get("byteOffset", 0)
    return maps.png_reader.decode_png(glb.blob[start : start + view["byteLength"]])[..., :3] / 255.0


def albedo_before_ao(glb):
    """Linear relative luminance of every texel with the chapter 20 AO multiply undone in the encoded space."""
    occlusion = texture(glb, "metallicRoughnessTexture")[..., 0]
    shipped = texture(glb, "baseColorTexture")
    encoded = np.clip(shipped / (1.0 - AO_STRENGTH * (1.0 - occlusion))[..., None], 0.0, 1.0)
    return maps.luminance(maps.srgb_to_linear(encoded))


def barycentric_grid():
    return np.array([(i / (GRID + 1), j / (GRID + 1)) for i in range(1, GRID + 1) for j in range(1, GRID + 1) if i + j <= GRID])


def node_samples(glb, index, luminance_map):
    """(luminance, area, is_team) per visible triangle of one mesh node; the luminance is the median of its interior samples, which
    ignores the bake margin that bleeds into the edge texels of thin tube strips."""
    prim = glb.doc["meshes"][glb.nodes[index]["mesh"]]["primitives"][0]
    order = glb.accessor(prim["indices"]).reshape(-1, 3)
    uv = glb.accessor(prim["attributes"]["TEXCOORD_0"])[order]
    red = glb.accessor(prim["attributes"]["COLOR_0"])[:, 0][order]
    triangles = kit.world_triangles(glb, index)
    visible = ~islands.in_hidden_patch(uv) & value.faces_up(triangles)
    weights = barycentric_grid()
    bary = np.c_[1 - weights.sum(axis=1), weights]
    texel = np.einsum("sk,tkc->tsc", bary, uv[visible]) * maps.MAP_SIZE
    cols = np.clip(texel[..., 0].astype(int), 0, maps.MAP_SIZE - 1)
    rows = np.clip(texel[..., 1].astype(int), 0, maps.MAP_SIZE - 1)
    lum = np.median(luminance_map[rows, cols], axis=1)
    return lum, value.triangle_area(triangles)[visible], (red[visible] > 0.5).all(axis=1)


def surface_samples(glb, names=None):
    luminance_map = albedo_before_ao(glb)
    indices = glb.mesh_nodes() if names is None else [glb.named(n) for n in names if glb.has(n)]
    samples = [node_samples(glb, index, luminance_map) for index in indices]
    return tuple(np.concatenate([s[k] for s in samples]) for k in range(3))


def shares(lum, area):
    total = area.sum()
    light = area[lum >= LIGHT_MIN].sum() / total
    mid = area[(lum >= MID[0]) & (lum <= MID[1])].sum() / total
    dark = area[lum < DARK_MAX].sum() / total
    return float(light), float(mid), float(dark)


def area_shares(glb):
    """{"all": (light, mid, dark), "without TEAM": (light, mid, dark)} of the visible surface before AO."""
    lum, area, team = surface_samples(glb)
    return {"all": shares(lum, area), "without TEAM": shares(lum[~team], area[~team])}


def node_mean_luminance(glb, names):
    """Area-weighted mean pre-AO luminance of the visible triangles of the named nodes."""
    lum, area, _ = surface_samples(glb, names)
    return float((lum * area).sum() / area.sum())
