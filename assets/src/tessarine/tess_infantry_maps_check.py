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
import tess_infantry_team as raster
from compare_glb import accessor

MAP_SIZE = 128
CANVAS_PARTS = ("mantle", "coat", "head", "chest_flap", "backpack")
CANVAS_HUE, CANVAS_SATURATION_MIN, CANVAS_LUMINANCE_MIN = (120.0, 200.0), 0.04, 0.10
TEAM_GREY_MEAN = (0.45, 0.74)
WRECK_TEAM_GREY_MEAN = (0.0, 0.10)
WRECK_TEAM_SATURATION = 0.02
TEAM_KEEP_LUMINANCE = 0.30
TEAM_KEEP_SHARE = 0.40
ERODE = 1
CANVAS_TEXELS_MIN = 12


def base_colour(glb):
    """(128, 128, 3) sRGB floats 0..1 of the base colour map."""
    doc = glb.document
    texture = doc["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    image = doc["images"][doc["textures"][texture]["source"]]
    view = doc["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    return png_reader.decode_png(glb.binary[start : start + view["byteLength"]])[..., :3] / 255.0


def occlusion(glb):
    """(128, 128) ambient occlusion: the red channel of the ORM map, 8-bit, Non-Color."""
    doc = glb.document
    texture = doc["materials"][0]["occlusionTexture"]["index"]
    image = doc["images"][doc["textures"][texture]["source"]]
    view = doc["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    return png_reader.decode_png(glb.binary[start : start + view["byteLength"]])[..., 0] / 255.0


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
    weights = raster.barycentric(corners, gx, gy)
    if weights is None:
        return mask
    u, v = weights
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
    rows = slice(max(0, int((1 - hi) * MAP_SIZE) - 1), int((1 - lo) * MAP_SIZE) + 1)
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


def is_amber(rgb):
    """Per colour: hue 15 to 50, S over 0.35 and V over 0.55 (sRGB floats shaped (..., 3))."""
    hue, saturation, value = color.hue_saturation_value(rgb)
    return (hue >= pal.AMBER_HUE[0]) & (hue <= pal.AMBER_HUE[1]) & (saturation > pal.AMBER_SATURATION) & (value > pal.AMBER_VALUE)


def amber_texels(glb):
    """Texels outside the TEAM zone whose colour is in the forbidden amber range."""
    nodes = list(glb.parts().values())
    return int(is_amber(base_colour(glb)[texels_of(glb, nodes, team=False)]).sum())


def canvas_texels(glb, name):
    """sRGB colours of the canvas texels of one part over its whole surface: its non-TEAM texels with the canvas hue and a luminance of at least 0.10 (below that a texel is frame or shadow)."""
    colours = base_colour(glb)[texels_of(glb, [glb.parts()[name]], team=False)]
    hue, saturation, _ = color.hue_saturation_value(colours)
    canvas = (hue >= CANVAS_HUE[0]) & (hue <= CANVAS_HUE[1]) & (saturation >= CANVAS_SATURATION_MIN) & (color.luminance(colours) >= CANVAS_LUMINANCE_MIN)
    return colours[canvas]


def canvas_deltas(mean):
    """CIEDE2000 of a mean sRGB colour to the canvas base and to each sand swatch."""
    lab = color.to_lab(mean)
    base = float(color.delta_e_2000(lab, color.to_lab(pal.hex_rgb(pal.HEX[pal.CANVAS]))))
    return base, {sand: float(color.delta_e_2000(lab, color.to_lab(pal.hex_rgb(sand)))) for sand in pal.SAND}


def canvas_distances(glb, canvas_parts=CANVAS_PARTS):
    """Per canvas part present: (texels, mean sRGB as the mip chain sees it, CIEDE2000 to the canvas base, CIEDE2000 to each sand swatch)."""
    result = {}
    for name in (part for part in canvas_parts if part in glb.parts()):
        texels = canvas_texels(glb, name)
        if len(texels) >= CANVAS_TEXELS_MIN:
            mean = color.to_srgb(color.to_linear(texels).mean(axis=0))
            result[name] = (len(texels), mean, *canvas_deltas(mean))
    return result


def team_texels(glb):
    """sRGB colours of the TEAM texels one texel in from their island edge."""
    nodes = list(glb.parts().values())
    return base_colour(glb)[eroded(texels_of(glb, nodes, team=True))]


def team_grey(glb):
    """Linear luminance of the TEAM texels: mean, 1st and 99th percentile, texels, share kept."""
    lum = color.luminance(team_texels(glb))
    return float(lum.mean()), float(np.percentile(lum, 1)), float(np.percentile(lum, 99)), len(lum), float((lum >= TEAM_KEEP_LUMINANCE).mean())


def team_saturation(glb):
    """Largest HSV saturation of any TEAM texel."""
    return float(color.hue_saturation_value(team_texels(glb))[1].max())
