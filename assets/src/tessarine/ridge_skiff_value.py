"""Value split of the ridge skiff surface from the base albedo before baked AO (numpy only).

nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/ridge_skiff_value.py public/models/tessarine/units"
The owner decision: the split is measured on the albedo before the AO multiply (chapter 20 still packs AO into the base map).
The pre-AO albedo is reconstructed from the GLB: structure_bake.pack stores base = albedo * (1 - 0.45 * (1 - occ)) with occ the
red channel of the ORM map, so albedo = base / that factor, rounded and clipped to 8 bits. Both maps are 8-bit files in the GLB,
so the reconstruction is exact to within one 8-bit level and is the same on every run; the bake's own float albedo is not stored.
The selftest repaints the light canvas texels at half value and the check must then fail. The wreck TEAM stubs are measured on the shipped
base map itself (with the AO as packed), which is what the player sees.

Chapter 11 sections 1 and 3: light skin over a dark frame, at least 40% of the surface at relative luminance 0.35 or higher,
at most 25% between 0.10 and 0.30, frame and cord under 0.07. The split is area weighted over every non-TEAM triangle (the
TEAM zone is a flat grey panel of its own): each triangle is sampled at its centroid and at three points near its corners, and
each sample reads the texel of the GLB base map at its UV.
"""

import sys

import numpy as np

import ridge_skiff_glb as glb
import ridge_skiff_team as team
import ridge_skiff_texels as texels

LIGHT = 0.35
MID = (0.10, 0.30)
MIN_LIGHT_SHARE = 0.40
MAX_MID_SHARE = 0.25
MAX_SCORCHED_MEAN, MAX_SCORCHED_P90, MAX_SCORCHED_SPREAD = 0.10, 0.14, 0.02
SAMPLES = np.array([[1 / 3, 1 / 3, 1 / 3], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7]])
AO_STRENGTH = 0.45
MUTANT_VALUE = 0.5
LUMA = np.array([0.2126729, 0.7151522, 0.0721750])


def linear(channel):
    return np.where(channel <= 0.04045, channel / 12.92, ((channel + 0.055) / 1.055) ** 2.4)


def relative_luminance(pixels):
    return linear(pixels[..., :3] / 255.0) @ LUMA


def part_samples(model, node, image, team_zone=False):
    """(sample texels, triangle area repeated per sample) over the part's non-TEAM triangles, or its TEAM triangles."""
    indices = model.indices(node)
    reds = model.corner_colours(node)[:, 0][indices]
    skin = (reds >= team.TEAM_LEVEL).all(axis=1) if team_zone else (reds < team.TEAM_LEVEL).any(axis=1)
    corners = model.world_vertices(node)[indices][skin]
    uvs = model.uvs(node)[indices][skin]
    areas = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1) / 2
    height, width = image.shape[:2]
    points = np.einsum("sk,tkc->tsc", SAMPLES, uvs)
    columns = np.clip((points[..., 0] * width).astype(int), 0, width - 1)
    rows = np.clip((points[..., 1] * height).astype(int), 0, height - 1)
    return image[rows, columns].reshape(-1, image.shape[2]), np.repeat(areas, len(SAMPLES))


def orm_image(model):
    doc = model.document
    texture = doc["materials"][0]["occlusionTexture"]["index"]
    return texels.decode_png(model.images()[doc["textures"][texture]["source"]])


def albedo_before_ao(model):
    """The base map with the AO multiply of structure_bake.pack divided out, every texel."""
    base = texels.base_image(model)
    occlusion = orm_image(model)[..., 0] / 255.0
    factor = (1.0 - AO_STRENGTH * (1.0 - occlusion))[..., None]
    albedo = base.copy()
    albedo[..., :3] = np.clip(np.rint(base[..., :3] / factor), 0, 255).astype(np.uint8)
    return albedo


def zone_samples(model, team_zone=False, image=None):
    """Pre-AO albedo texels and area weights over every triangle of the non-TEAM surface, or of the TEAM zone."""
    image = albedo_before_ao(model) if image is None else image
    rows, weights = [], []
    for node in model.parts().values():
        part_rows, part_weights = part_samples(model, node, image, team_zone)
        rows.append(part_rows)
        weights.append(part_weights)
    return np.concatenate(rows), np.concatenate(weights)


def team_luminance(model):
    """(area-weighted mean and 90th percentile of the relative luminance, mean channel spread in 0..1) of the TEAM texels on the shipped base map, as the player sees them."""
    rows, weights = zone_samples(model, team_zone=True, image=texels.base_image(model))
    values = relative_luminance(rows)
    order = np.argsort(values)
    cumulative = np.cumsum(weights[order]) / weights.sum()
    p90 = float(values[order][np.searchsorted(cumulative, 0.9)])
    spread = float((weights * (rows[:, :3].max(axis=1).astype(float) - rows[:, :3].min(axis=1))).sum() / weights.sum() / 255.0)
    return float((values * weights).sum() / weights.sum()), p90, spread


def check_scorched_team(model):
    """Wreck TEAM stubs are scorched neutral dark grey (chapter 11 section 4)."""
    mean, p90, spread = team_luminance(model)
    print(f"WRECK_TEAM mean={mean:.3f} p90={p90:.3f} spread={spread:.3f}")
    found = []
    if mean > MAX_SCORCHED_MEAN or p90 > MAX_SCORCHED_P90:
        found.append(f"wear 0: TEAM stubs are not scorched dark, luminance mean {mean:.3f} p90 {p90:.3f} over {MAX_SCORCHED_MEAN} and {MAX_SCORCHED_P90}")
    if spread > MAX_SCORCHED_SPREAD:
        found.append(f"wear 0: TEAM stubs are not neutral grey, channel spread {spread:.3f} over {MAX_SCORCHED_SPREAD}")
    return found


def value_split(model, image=None):
    """Area-weighted share of the non-TEAM surface that is light (0.35 and up) and mid (0.10 to 0.30)."""
    texel_rows, weights = zone_samples(model, image=image)
    values = relative_luminance(texel_rows)
    light = float(weights[values >= LIGHT].sum() / weights.sum())
    mid = float(weights[(values >= MID[0]) & (values <= MID[1])].sum() / weights.sum())
    return light, mid


def check_value(model, wear, image=None):
    light, mid = value_split(model, image)
    print(f"VALUE_SPLIT wear={wear} light={light:.3f} mid={mid:.3f}")
    found = []
    if light < MIN_LIGHT_SHARE:
        found.append(f"wear {wear}: {light:.3f} of the non-TEAM surface is at luminance {LIGHT} or more, under {MIN_LIGHT_SHARE}")
    if mid > MAX_MID_SHARE:
        found.append(f"wear {wear}: {mid:.3f} of the non-TEAM surface is in {MID[0]} to {MID[1]}, over {MAX_MID_SHARE}")
    return found


def darkened_canvas(model):
    image = albedo_before_ao(model)
    light = relative_luminance(image) >= LIGHT
    image[light, :3] = (image[light, :3] * MUTANT_VALUE).astype(np.uint8)
    return image


def main(directory):
    model = dict(glb.load_states(directory))[100]
    real, mutant = check_value(model, 100), check_value(model, 100, darkened_canvas(model))
    print("VALUE_SELFTEST " + ("OK" if not real and mutant else "FAILED"))
    return 0 if not real and mutant else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
