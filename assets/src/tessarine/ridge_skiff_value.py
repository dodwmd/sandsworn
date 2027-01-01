"""Value split of the ridge skiff surface from the baked base map (numpy only).

Chapter 11 sections 1 and 3: light skin over a dark frame, at least 40% of the surface at relative luminance 0.35 or higher,
at most 25% between 0.10 and 0.30, frame and cord under 0.07. The split is area weighted over every non-TEAM triangle (the
TEAM zone is a flat grey panel of its own): each triangle is sampled at its centroid and at three points near its corners, and
each sample reads the texel of the GLB base map at its UV.
"""

import numpy as np

import ridge_skiff_team as team
import ridge_skiff_texels as texels

LIGHT = 0.35
MID = (0.10, 0.30)
MIN_LIGHT_SHARE = 0.40
MAX_MID_SHARE = 0.25
SAMPLES = np.array([[1 / 3, 1 / 3, 1 / 3], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7]])
LUMA = np.array([0.2126729, 0.7151522, 0.0721750])


def linear(channel):
    return np.where(channel <= 0.04045, channel / 12.92, ((channel + 0.055) / 1.055) ** 2.4)


def relative_luminance(pixels):
    return linear(pixels[..., :3] / 255.0) @ LUMA


def part_samples(model, node, image):
    """(luminance of each sample, triangle area repeated per sample) over the part's non-TEAM triangles."""
    indices = model.indices(node)
    skin = (model.corner_colours(node)[:, 0][indices] < team.TEAM_LEVEL).any(axis=1)
    corners = model.world_vertices(node)[indices][skin]
    uvs = model.uvs(node)[indices][skin]
    areas = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1) / 2
    height, width = image.shape[:2]
    points = np.einsum("sk,tkc->tsc", SAMPLES, uvs)
    columns = np.clip((points[..., 0] * width).astype(int), 0, width - 1)
    rows = np.clip((points[..., 1] * height).astype(int), 0, height - 1)
    return relative_luminance(image[rows, columns]).ravel(), np.repeat(areas, len(SAMPLES))


def value_split(model):
    """Area-weighted share of the non-TEAM surface that is light (0.35 and up) and mid (0.10 to 0.30)."""
    image = texels.base_image(model)
    values, weights = [], []
    for node in model.parts().values():
        part_values, part_weights = part_samples(model, node, image)
        values.append(part_values)
        weights.append(part_weights)
    values, weights = np.concatenate(values), np.concatenate(weights)
    light = float(weights[values >= LIGHT].sum() / weights.sum())
    mid = float(weights[(values >= MID[0]) & (values <= MID[1])].sum() / weights.sum())
    return light, mid


def check_value(model, wear):
    light, mid = value_split(model)
    print(f"VALUE_SPLIT wear={wear} light={light:.3f} mid={mid:.3f}")
    found = []
    if light < MIN_LIGHT_SHARE:
        found.append(f"wear {wear}: {light:.3f} of the non-TEAM surface is at luminance {LIGHT} or more, under {MIN_LIGHT_SHARE}")
    if mid > MAX_MID_SHARE:
        found.append(f"wear {wear}: {mid:.3f} of the non-TEAM surface is in {MID[0]} to {MID[1]}, over {MAX_MID_SHARE}")
    return found
