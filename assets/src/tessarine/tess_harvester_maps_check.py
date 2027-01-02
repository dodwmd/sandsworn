"""Baked-map checks for the Tessarine harvester GLBs: amber rule, canvas distance from sand, TEAM grey, wear G.

Reads the base colour map and COLOR_0 out of each exported GLB. Used by tess_harvester_check; pure numpy.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
sys.path.insert(0, os.path.join(HERE, "..", "world"))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
import check_sandwyrm_glb as png_reader
import tess_color as color
import tess_palette as pal
import tess_wear as wearing
from tess_atlas import VISIBLE_SCALE

MAP_SIZE = 512
TEAM_GREY = (0.45, 0.75)
TEAM_GREY_MEAN = 0.08
TAPE_LUMINANCE = 0.6
WRECK_TEAM_SLACK = 0.01
WRECK_CLOTH_MAX = 0.12
TEAM_CHANNEL_SPREAD = 0.03
CLOTH_NODES = ("harvester_sling", "harvester_lid", "harvester_cab_shade", "harvester_flap_L", "harvester_flap_R")


class Maps:
    def __init__(self, glb):
        self.glb = glb

    def base_colour(self):
        """(512, 512, 3) sRGB floats 0..1 of the base colour map."""
        doc = self.glb.doc
        index = doc["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
        image = doc["images"][doc["textures"][index]["source"]]
        view = doc["bufferViews"][image["bufferView"]]
        start = view.get("byteOffset", 0)
        return png_reader.decode_png(self.glb.blob[start : start + view["byteLength"]])[..., :3] / 255.0

    def triangles(self, index):
        prim = self.glb.doc["meshes"][self.glb.nodes[index]["mesh"]]["primitives"][0]
        order = self.glb.accessor(prim["indices"]).reshape(-1, 3)
        uv = self.glb.accessor(prim["attributes"]["TEXCOORD_0"])[order]
        red = self.glb.accessor(prim["attributes"]["COLOR_0"])[:, 0][order]
        return uv, red


def uv_mask(uv):
    """Texels covered by triangles with UVs `uv` (n, 3, 2), glTF convention: v runs down."""
    mask = np.zeros((MAP_SIZE, MAP_SIZE), bool)
    for tri in uv:
        corners = tri * MAP_SIZE
        x0, x1 = int(corners[:, 0].min()), int(np.ceil(corners[:, 0].max()))
        y0, y1 = int(corners[:, 1].min()), int(np.ceil(corners[:, 1].max()))
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        a, b, c = corners
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9:
            continue
        u = ((gx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (gy - a[1])) / det
        v = ((b[0] - a[0]) * (gy - a[1]) - (gx - a[0]) * (b[1] - a[1])) / det
        inside = (u >= 0) & (v >= 0) & (u + v <= 1)
        rows, cols = np.clip(gy.astype(int), 0, MAP_SIZE - 1), np.clip(gx.astype(int), 0, MAP_SIZE - 1)
        mask[rows[inside], cols[inside]] = True
    return mask


def srgb_to_linear(values):
    return np.where(values <= 0.04045, values / 12.92, ((values + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(values):
    return np.where(values <= 0.0031308, values * 12.92, 1.055 * values ** (1 / 2.4) - 0.055)


def luminance(rgb):
    return rgb @ np.array([0.2126, 0.7152, 0.0722])


def amber_pixels(image):
    count = 0
    for row in image.reshape(-1, 3):
        count += pal.is_amber(tuple(row))
    return count


def patch_mask():
    """Texels of the shared hidden-face strip (top-right in Blender v, so the first rows of the image)."""
    mask = np.zeros((MAP_SIZE, MAP_SIZE), bool)
    edge = int(np.ceil(VISIBLE_SCALE * MAP_SIZE))
    mask[: MAP_SIZE - edge + 1, edge - 1 :] = True
    return mask


def node_texels(glb, nodes, team):
    """Mask of the texels under the triangles of `nodes` that are (team) or are not TEAM, minus the hidden-face strip."""
    maps = Maps(glb)
    parts = []
    for name in nodes:
        if glb.has(name):
            uv, red = maps.triangles(glb.named(name))
            chosen = uv[(red > 0.5).all(axis=1)] if team else uv[(red <= 0.5).any(axis=1)]
            if len(chosen):
                parts.append(chosen)
    return uv_mask(np.concatenate(parts)) & ~patch_mask() if parts else np.zeros((MAP_SIZE, MAP_SIZE), bool)


def canvas_texels(glb):
    """sRGB texels of the visible untagged cloth, without the salt seam tape (its own palette colour, luminance 0.75)."""
    mask = node_texels(glb, CLOTH_NODES, team=False)
    texels = Maps(glb).base_colour()[mask]
    return texels[luminance(srgb_to_linear(texels)) < TAPE_LUMINANCE]


def canvas_mean(glb):
    """Mean canvas colour, averaged in linear light as the GPU mip chain sees it."""
    return linear_to_srgb(srgb_to_linear(canvas_texels(glb)).mean(axis=0))


def canvas_distances(glb):
    """CIEDE2000 of the mean canvas albedo to each sand swatch, and to the palette canvas; the mean itself."""
    mean = canvas_mean(glb)
    lab = color.to_lab(mean)
    sand = {hex_: float(color.delta_e_2000(lab, color.to_lab(pal.hex_rgb(hex_)))) for hex_ in pal.SAND}
    base = float(color.delta_e_2000(lab, color.to_lab(pal.hex_rgb(pal.HEX[pal.CANVAS]))))
    return sand, base, mean


def eroded(mask, texels=2):
    """`mask` without the texels within `texels` of its edge: the bake bleeds a neighbouring island into the border texels."""
    for _ in range(texels):
        padded = np.pad(mask, 1)
        mask = mask & padded[:-2, 1:-1] & padded[2:, 1:-1] & padded[1:-1, :-2] & padded[1:-1, 2:]
    return mask


def team_grey(glb):
    """Linear luminance of the visible TEAM texels two texels in from their island edge: (mean, 1st and 99th percentile, largest channel spread)."""
    every = [glb.nodes[i]["name"] for i in glb.mesh_nodes()]
    texels = srgb_to_linear(Maps(glb).base_colour()[eroded(node_texels(glb, every, team=True))])
    lum = luminance(texels)
    return float(lum.mean()), float(np.percentile(lum, 1)), float(np.percentile(lum, 99)), float((texels.max(axis=1) - texels.min(axis=1)).max())


def team_grey_problems(glb, wear):
    """Messages when the TEAM albedo leaves its band: neutral grey 0.60 +- 0.08 (range 0.45-0.75), dark scorched grey at the wreck."""
    mean, low, high, spread = team_grey(glb)
    problems = []
    if wear == 0:
        floor, ceiling = pal.WRECK_TEAM_GREY
        if not floor <= mean <= ceiling + WRECK_TEAM_SLACK:
            problems.append(f"wreck TEAM luminance mean {mean:.3f} outside {floor}-{ceiling + WRECK_TEAM_SLACK}")
    else:
        if abs(mean - pal.TEAM_GREY) > TEAM_GREY_MEAN:
            problems.append(f"TEAM luminance mean {mean:.3f} not {pal.TEAM_GREY} +- {TEAM_GREY_MEAN}")
        if low < TEAM_GREY[0] - 0.05 or high > TEAM_GREY[1] + 0.05:
            problems.append(f"TEAM luminance p1 {low:.3f} p99 {high:.3f} outside {TEAM_GREY}")
    if spread >= TEAM_CHANNEL_SPREAD:
        problems.append(f"TEAM channel spread {spread:.3f}")
    return problems


def wreck_cloth_problems(glb):
    """Messages when an untagged texel of a cloth node at the wreck is brighter than scorch (chapter 11 section 5: no untagged cloth survives)."""
    texels = srgb_to_linear(Maps(glb).base_colour()[eroded(node_texels(glb, CLOTH_NODES, team=False))])
    brightest = float(luminance(texels).max())
    return [f"untagged texel luminance {brightest:.3f} above {WRECK_CLOTH_MAX}"] if brightest > WRECK_CLOTH_MAX else []


def corner_wear(glb):
    """(non-TEAM mean G, TEAM mean G) over the corner colours of every node."""
    plain, team = [], []
    for index in glb.mesh_nodes():
        prim = glb.doc["meshes"][glb.nodes[index]["mesh"]]["primitives"][0]
        colours = glb.accessor(prim["attributes"]["COLOR_0"])
        plain.append(colours[colours[:, 0] <= 0.5, 1])
        team.append(colours[colours[:, 0] > 0.5, 1])
    plain, team = np.concatenate(plain), np.concatenate(team)
    return float(plain.mean()), float(team.mean()) if len(team) else None


def wear_problems(glb, wear):
    plain, team = corner_wear(glb)
    low, high = wearing.BANDS[wear]
    problems = []
    if not low <= plain <= high:
        problems.append(f"non-TEAM wear G mean {plain:.3f} outside {low:.2f}-{high:.2f}")
    if team is not None and plain - team < wearing.TEAM_DROP_MIN:
        problems.append(f"TEAM wear G {team:.3f} is only {plain - team:.3f} below the rest")
    return problems
