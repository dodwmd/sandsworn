"""Chapter 11 section 3 value split and salt white share of the Tessarine scout buggy, measured on the albedo before AO.

The shipped base map keeps the chapter 20 AO multiply and the ORM map carries the occlusion, so the pre-AO albedo is rebuilt on the
encoded texel (tess_buggy_maps_check.albedo_before_ao) and only then decoded to linear Rec. 709 luminance. Two weightings, both
over wear 100, 60 and 25, each with the TEAM triangles counted and with them left out:
  - camera-visible area: the area each triangle shows to parallel views from 16 azimuths at 30 and 45 degrees above the ground
    (tess_infantry_visible), read at the centres of a fine barycentric grid of its UV triangle (36 points); the shared hidden patch weighs nothing;
  - RTS pixels: the covered pixels of the 1920 x 1080 view at 22 tiles over 8 azimuths, each pixel the albedo at its UV.
Salt white is the texels nearest the salt swatch among the palette colours in CIE Lab, outside the TEAM zone.
"""

from typing import NamedTuple

import numpy as np

import meridian_bulwark_tank_check as kit
import tess_buggy_maps_check as bmaps
import tess_color as color
import tess_harvester_islands as islands
import tess_harvester_maps_check as maps
import tess_harvester_pixel_check as pixels
import tess_infantry_visible as visible
import tess_palette as pal

GRID = 8
BARYCENTRIC = np.array([[(i + 1 / 3) / GRID, (j + 1 / 3) / GRID, 1 - (i + j + 2 / 3) / GRID] for i in range(GRID) for j in range(GRID - i)])
LIGHT, MID, FRAME_CEILING = 0.35, (0.10, 0.30), 0.07
LIGHT_SHARE_MIN, MID_SHARE_MAX, SALT_SHARE_MAX = 0.40, 0.25, 0.03
FRAME_NODES = tuple(bmaps.PREFIX + name for name in ("body", "hoop", "post"))
PALETTE = list(pal.HEX)


def painted_swatch(region):
    """sRGB of a palette colour as it is painted before AO: canvas and the hidden patch carry the bake lift (tess_palette.CANVAS_BAKE_LIFT)."""
    rgb = pal.hex_rgb(pal.HEX[region])
    if region not in (pal.CANVAS, pal.HIDDEN):
        return np.array(rgb)
    return maps.linear_to_srgb(np.clip(maps.srgb_to_linear(np.array(rgb)) * pal.CANVAS_BAKE_LIFT, 0.0, 1.0))


PALETTE_LAB = color.to_lab(np.array([painted_swatch(region) for region in PALETTE]))
TEAM_LEFT_OUT_GATED = (100, 60)


class Surface(NamedTuple):
    triangles: np.ndarray
    uvs: np.ndarray
    team: np.ndarray
    weight: np.ndarray
    frame: np.ndarray


def gather(glb):
    """World triangles, their UV corners, TEAM flags and frame flags over every mesh node."""
    tris, uvs, team, frame = [], [], [], []
    for index in glb.mesh_nodes():
        prim = glb.doc["meshes"][glb.nodes[index]["mesh"]]["primitives"][0]
        order = glb.accessor(prim["indices"]).reshape(-1, 3)
        red = glb.accessor(prim["attributes"]["COLOR_0"])[:, 0][order]
        triangles = kit.world_triangles(glb, index)
        tris.append(triangles)
        uvs.append(glb.accessor(prim["attributes"]["TEXCOORD_0"])[order])
        team.append((red > 0.5).all(axis=1))
        frame.append(np.full(len(triangles), glb.nodes[index]["name"] in FRAME_NODES))
    return np.concatenate(tris), np.concatenate(uvs), np.concatenate(team), np.concatenate(frame)


def surface(glb):
    triangles, uvs, team, frame = gather(glb)
    weight = visible.visible_area(triangles) * ~islands.in_hidden_patch(uvs)
    return Surface(triangles, uvs, team, weight, frame)


def texel_positions(uv):
    points = np.einsum("sk,nkc->nsc", BARYCENTRIC, uv) * maps.MAP_SIZE
    return np.clip(points[..., 1].astype(int), 0, maps.MAP_SIZE - 1), np.clip(points[..., 0].astype(int), 0, maps.MAP_SIZE - 1)


def share(surf, image, test, keep):
    """Area share of the kept triangles whose four samples of `image` pass `test`."""
    rows, cols = texel_positions(surf.uvs)
    weight = surf.weight * keep
    return float((weight * test(image[rows, cols]).mean(axis=1)).sum() / weight.sum())


def luminance_image(glb):
    return maps.luminance(maps.srgb_to_linear(bmaps.albedo_before_ao(glb)))


def split_of(surf, lum, keep):
    return (
        share(surf, lum, lambda s: s >= LIGHT, keep),
        share(surf, lum, lambda s: (s >= MID[0]) & (s < MID[1]), keep),
        share(surf, lum, lambda s: s < FRAME_CEILING, keep),
    )


def team_zone(surf):
    """Texels under any TEAM triangle, including the hidden TEAM patch."""
    return maps.uv_mask(surf.uvs[surf.team])


def frame_statistics(surf, lum):
    """(area-weighted mean luminance, share of the area at or above the frame ceiling) of the frame parts."""
    rows, cols = texel_positions(surf.uvs[surf.frame])
    samples, weight = lum[rows, cols].mean(axis=1), surf.weight[surf.frame]
    return float((samples * weight).sum() / weight.sum()), float((weight * (samples >= FRAME_CEILING)).sum() / weight.sum())


def nearest_is_salt(rgb):
    distance = np.linalg.norm(color.to_lab(rgb)[..., None, :] - PALETTE_LAB, axis=-1)
    return np.array(PALETTE)[distance.argmin(axis=-1)] == pal.SALT


def salt_image(glb, zone):
    """(512, 512) 1.0 on salt texels outside the TEAM zone, else 0.0."""
    return (nearest_is_salt(bmaps.albedo_before_ao(glb)) & ~zone).astype(float)


def pixel_values(surf, image, azimuths=kit.AZIMUTHS):
    """[per-azimuth array of the map value under every covered pixel]."""
    return [pixels.raster_luminance(surf.triangles, surf.uvs, image, azimuth) for azimuth in azimuths]


def pixel_split(surf, lum, zone, count_team):
    """Mean over the azimuths of the (light, mid, dark) pixel shares."""
    per_view = []
    for values, inside in zip(pixel_values(surf, lum), pixel_values(surf, zone.astype(float))):
        keep = np.ones(len(values), bool) if count_team else inside < 0.5
        chosen = values[keep]
        per_view.append(((chosen >= LIGHT).mean(), ((chosen >= MID[0]) & (chosen < MID[1])).mean(), (chosen < FRAME_CEILING).mean()))
    return tuple(float(v) for v in np.mean(per_view, axis=0))


def pixel_salt(surf, salt):
    return float(np.mean([values.mean() for values in pixel_values(surf, salt)]))


def split_problems(label, light, mid):
    problems = []
    if light < LIGHT_SHARE_MIN:
        problems.append(f"{label}: {100 * light:.1f}% of the surface at luminance {LIGHT} or higher, under {100 * LIGHT_SHARE_MIN:.0f}%")
    if mid > MID_SHARE_MAX:
        problems.append(f"{label}: {100 * mid:.1f}% of the surface in {MID[0]} to {MID[1]}, over {100 * MID_SHARE_MAX:.0f}%")
    return problems


def value_problems(glb, wear):
    """Messages for the gated split, salt and frame rules of one state; prints every measured figure."""
    surf, lum = surface(glb), luminance_image(glb)
    zone = team_zone(surf)
    problems = []
    for count_team, tag in ((True, "TEAM counted"), (False, "TEAM left out")):
        keep = np.ones(len(surf.weight), bool) if count_team else ~surf.team
        area = split_of(surf, lum, keep)
        rts = pixel_split(surf, lum, zone, count_team)
        print(f"VALUE_SPLIT wear {wear} {tag}: visible area light {100 * area[0]:.1f}% mid {100 * area[1]:.1f}% | RTS pixels light {100 * rts[0]:.1f}% mid {100 * rts[1]:.1f}%")
        if count_team or wear in TEAM_LEFT_OUT_GATED:
            problems += split_problems(f"wear {wear} visible area, {tag}", area[0], area[1]) + split_problems(f"wear {wear} RTS pixels, {tag}", rts[0], rts[1])
    mean, excess = frame_statistics(surf, lum)
    print(f"VALUE_FRAME wear {wear}: mean luminance {mean:.3f}, {100 * excess:.1f}% of the frame area at {FRAME_CEILING} or higher")
    problems += [f"wear {wear}: frame mean luminance {mean:.3f} is not under {FRAME_CEILING}"] if mean >= FRAME_CEILING else []
    salt = salt_image(glb, zone)
    salt_area, salt_pixels = share(surf, salt, lambda s: s > 0.5, np.ones(len(surf.weight), bool)), pixel_salt(surf, salt)
    print(f"SALT_SHARE wear {wear}: visible area {100 * salt_area:.2f}% RTS pixels {100 * salt_pixels:.2f}%")
    problems += [f"wear {wear}: salt white is {100 * v:.1f}% of the surface ({k}), over {100 * SALT_SHARE_MAX:.0f}%" for k, v in (("visible area", salt_area), ("RTS pixels", salt_pixels)) if v > SALT_SHARE_MAX]
    return problems
