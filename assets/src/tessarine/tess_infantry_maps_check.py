"""Baked-map checks for the Tessarine infantry GLBs: amber rule, canvas distance from sand, TEAM grey (pure numpy).

The base colour map and the triangle UVs come out of the exported GLB, so the numbers are those of the committed asset.
Texels are picked by rasterising the UV triangles of the nodes asked for; the shared hidden patch is never counted.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in (HERE, os.path.join(HERE, "..", "world"), os.path.join(HERE, "..", "..", "tools")):
    sys.path.insert(0, folder)
import check_sandwyrm_glb as png_reader
import tess_infantry_color as color
import tess_infantry_palette as pal
from compare_glb import accessor

MAP_SIZE = 128
CANVAS_HEIGHTS = (0.43, 0.56)
TEAM_GREY_MEAN = (0.45, 0.75)
TEAM_KEEP_LUMINANCE = 0.30
TEAM_KEEP_SHARE = 0.40
ERODE = 1


def base_colour(glb):
    """(128, 128, 3) sRGB floats 0..1 of the base colour map."""
    doc = glb.document
    texture = doc["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    image = doc["images"][doc["textures"][texture]["source"]]
    view = doc["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    return png_reader.decode_png(glb.binary[start : start + view["byteLength"]])[..., :3] / 255.0


def triangle_uvs(glb, node):
    """UV corners (n, 3, 2) and the vertex colour R at each corner (n, 3) of one part node."""
    prim = glb.primitives(node)[0]
    order = accessor(glb.document, glb.binary, prim["indices"]).astype(np.int64).reshape(-1, 3)
    uv = accessor(glb.document, glb.binary, prim["attributes"]["TEXCOORD_0"]).astype(np.float64)[order]
    return uv, glb.colours(node)[:, 0][order]


def triangle_mask(corners):
    """Texels whose centre lies inside one UV triangle, corners in texels."""
    mask = np.zeros((MAP_SIZE, MAP_SIZE), bool)
    x0, x1 = int(corners[:, 0].min()), int(np.ceil(corners[:, 0].max()))
    y0, y1 = int(corners[:, 1].min()), int(np.ceil(corners[:, 1].max()))
    gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    a, b, c = corners
    det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(det) < 1e-9:
        return mask
    u = ((gx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (gy - a[1])) / det
    v = ((b[0] - a[0]) * (gy - a[1]) - (gx - a[0]) * (b[1] - a[1])) / det
    inside = (u >= 0) & (v >= 0) & (u + v <= 1)
    rows, cols = np.clip(gy.astype(int), 0, MAP_SIZE - 1), np.clip(gx.astype(int), 0, MAP_SIZE - 1)
    mask[rows[inside], cols[inside]] = True
    return mask


def uv_mask(uv):
    mask = np.zeros((MAP_SIZE, MAP_SIZE), bool)
    for tri in uv:
        mask |= triangle_mask(tri * MAP_SIZE)
    return mask


def patch_mask():
    """The shared hidden-face patch in image rows (glTF v runs down, Blender v up)."""
    mask = np.zeros((MAP_SIZE, MAP_SIZE), bool)
    lo, hi = pal.PATCH_ORIGIN[0], pal.PATCH_ORIGIN[0] + pal.PATCH_SIZE
    rows = slice(int((1 - hi) * MAP_SIZE) - 1, int((1 - lo) * MAP_SIZE) + 1)
    mask[rows, int(lo * MAP_SIZE) - 1 :] = True
    return mask


def eroded(mask, texels=ERODE):
    for _ in range(texels):
        padded = np.pad(mask, 1)
        mask = mask & padded[:-2, 1:-1] & padded[2:, 1:-1] & padded[1:-1, :-2] & padded[1:-1, 2:]
    return mask


def chosen_uvs(glb, nodes, team, keep=None):
    chosen = []
    for node in nodes:
        uv, red = triangle_uvs(glb, node)
        flag = (red > 0.5).all(axis=1) if team else (red <= 0.5).any(axis=1)
        if keep is not None:
            flag &= keep(glb, node)
        chosen.append(uv[flag])
    return np.concatenate(chosen) if chosen else np.zeros((0, 3, 2))


def texels_of(glb, nodes, team, keep=None):
    return uv_mask(chosen_uvs(glb, nodes, team, keep)) & ~patch_mask()


def canvas_body(glb, node):
    """Triangles of a node whose centre is in CANVAS_HEIGHTS: the waist and chest bands, not the hem tape or the collar."""
    corners = glb.world_vertices(node)[glb.triangles(node)]
    height = corners[..., 2].mean(axis=1)
    return (height > CANVAS_HEIGHTS[0]) & (height < CANVAS_HEIGHTS[1])


def hue_saturation_value(image):
    high, low = image.max(axis=-1), image.min(axis=-1)
    spread = np.maximum(high - low, 1e-12)
    r, g, b = image[..., 0], image[..., 1], image[..., 2]
    hue = np.where(high == r, ((g - b) / spread) % 6, np.where(high == g, (b - r) / spread + 2, (r - g) / spread + 4)) * 60.0
    return hue, np.where(high > 0, (high - low) / np.maximum(high, 1e-12), 0.0), high


def amber_texels(glb):
    """Texels outside the TEAM zone whose colour is in the forbidden amber range (hue 15 to 50, S over 0.35, V over 0.55)."""
    nodes = list(glb.parts().values())
    mask = texels_of(glb, nodes, team=False)
    hue, saturation, value = hue_saturation_value(base_colour(glb)[mask])
    return int(((hue >= pal.AMBER_HUE[0]) & (hue <= pal.AMBER_HUE[1]) & (saturation > pal.AMBER_SATURATION) & (value > pal.AMBER_VALUE)).sum())


def canvas_distances(glb):
    """CIEDE2000 of the mean canvas albedo (linear average, as the mip chain sees it) to each sand swatch, and that mean."""
    mask = texels_of(glb, [glb.parts()["coat"]], team=False, keep=canvas_body)
    mean = color.to_srgb(color.to_linear(base_colour(glb)[mask]).mean(axis=0))
    lab = color.to_lab(mean)
    return {sand: float(color.delta_e_2000(lab, color.to_lab(pal.hex_rgb(sand)))) for sand in pal.SAND}, mean


def team_grey(glb):
    """Linear luminance of the TEAM texels one texel in from their island edge: mean, 1st and 99th percentile, texels, share kept."""
    nodes = list(glb.parts().values())
    mask = eroded(texels_of(glb, nodes, team=True))
    lum = color.luminance(base_colour(glb)[mask])
    return float(lum.mean()), float(np.percentile(lum, 1)), float(np.percentile(lum, 99)), int(mask.sum()), float((lum >= TEAM_KEEP_LUMINANCE).mean())
