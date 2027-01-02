"""Value split of the baked albedo (chapter 11 section 3, and the section 4 wreck), gated on the visible-area weighting.

The split is measured on the albedo before baked AO is multiplied in. figure_bake multiplies the linear albedo by
1 - 0.45 * (1 - AO) and saves it as the base colour map, with AO in the red channel of the ORM map; both maps are in the GLB.
The albedo is rebuilt as chapter 20 section 1 states it: the sRGB-encoded base texel divided by 1 - 0.45 * (1 - ORM red), then
decoded to linear. Chapter 20 packing, tint and the 45% strength stay as they are for every model.

Each triangle is read at four points of its UV triangle. `visible` weights it by the area the RTS camera angles see of it
(tess_infantry_visible), so hidden faces count for nothing; this is the only gated weighting (owner decision). `textured` weights
it by its surface area, every triangle that owns texels (the shared hidden patch is excluded); it is printed as INFO and never
fails the check. Wear 100, 60 and 25 pass when, under the visible weighting, at least 40% of the surface has linear luminance 0.35 or higher and at most 25% lies in 0.10
to 0.30, and at most 3% of the frame parts (legs, belt, torso, water-skin) reach 0.07. The wreck has its own band: at most 10%
at 0.35 or higher (no pale cloth left) and at least 60% under 0.10.
"""

import numpy as np

import tess_infantry_color as color
import tess_infantry_maps_check as maps
import tess_infantry_visible as visible

BARYCENTRIC = np.array([[1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]])
AO_STRENGTH = 0.45
LIGHT, MID, FRAME_CEILING = 0.35, (0.10, 0.30), 0.07
LIGHT_SHARE_MIN, MID_SHARE_MAX, FRAME_EXCESS_MAX = 0.40, 0.25, 0.03
WRECK_LIGHT_MAX, WRECK_DARK_MIN, DARK = 0.10, 0.60, 0.10
FRAME_PARTS = ("leg_L", "leg_R", "hips", "torso", "water_skin")
GATED, INFO = "visible", "textured"


def texel_positions(uv):
    points = np.einsum("sk,nkc->nsc", BARYCENTRIC, uv) * maps.MAP_SIZE
    return np.clip(points[..., 1].astype(int), 0, maps.MAP_SIZE - 1), np.clip(points[..., 0].astype(int), 0, maps.MAP_SIZE - 1)


def pre_ao_luminance(base, occlusion):
    """Linear luminance of the albedo before the AO multiply: the encoded base texel over the AO factor, then decoded."""
    occlusion_factor = 1.0 - AO_STRENGTH * (1.0 - occlusion)
    return color.luminance(base / occlusion_factor[..., None])


def albedo_luminance(glb):
    return pre_ao_luminance(maps.base_colour(glb), maps.occlusion(glb))


def footprint(glb):
    """Per part: the weight of each triangle under each weighting and the (rows, columns) of its four samples; hidden-patch triangles weigh 0."""
    patch = maps.patch_mask()
    parts = glb.parts()
    triangles = {name: glb.world_vertices(node)[glb.triangles(node)] for name, node in parts.items()}
    seen = visible.visible_area(np.concatenate(list(triangles.values())))
    result, start = {}, 0
    for name, node in parts.items():
        rows, columns = texel_positions(maps.triangle_uvs(glb, node)[0])
        owned = ~patch[rows[:, 0], columns[:, 0]]
        count = len(triangles[name])
        weights = {"visible": seen[start : start + count] * owned, "textured": visible.triangle_areas(triangles[name]) * owned}
        result[name] = (weights, rows, columns)
        start += count
    return result


def sampled(parts_footprint, image):
    """Per part: its triangle weights and the (n, 4) values of an (h, w) image at the four samples of each triangle."""
    return {name: (weights, image[rows, columns]) for name, (weights, rows, columns) in parts_footprint.items()}


def share(parts, weighting, test):
    total = sum(weights[weighting].sum() for weights, _ in parts.values())
    hit = sum((weights[weighting] * test(samples).mean(axis=1)).sum() for weights, samples in parts.values())
    return float(hit / total)


def frame_excess(parts, weighting, frame_parts=FRAME_PARTS):
    frame = {name: entry for name, entry in parts.items() if name in frame_parts}
    return share(frame, weighting, lambda samples: samples >= FRAME_CEILING)


def split(parts, weighting, frame_parts=FRAME_PARTS):
    light = share(parts, weighting, lambda samples: samples >= LIGHT)
    mid = share(parts, weighting, lambda samples: (samples >= MID[0]) & (samples < MID[1]))
    dark = share(parts, weighting, lambda samples: samples < DARK)
    return light, mid, dark, frame_excess(parts, weighting, frame_parts)


def rules(wear, light, mid, dark, excess):
    if wear == 0:
        return [
            (light <= WRECK_LIGHT_MAX, f"{100 * light:.1f}% of the surface is at {LIGHT} or higher, over {100 * WRECK_LIGHT_MAX:.0f}%"),
            (dark >= WRECK_DARK_MIN, f"{100 * dark:.1f}% of the surface is under {DARK}, under {100 * WRECK_DARK_MIN:.0f}%"),
        ]
    return [
        (light >= LIGHT_SHARE_MIN, f"{100 * light:.1f}% of the surface is at {LIGHT} or higher, under {100 * LIGHT_SHARE_MIN:.0f}%"),
        (mid <= MID_SHARE_MAX, f"{100 * mid:.1f}% of the surface is in {MID[0]} to {MID[1]}, over {100 * MID_SHARE_MAX:.0f}%"),
        (excess <= FRAME_EXCESS_MAX, f"{100 * excess:.1f}% of the frame reaches luminance {FRAME_CEILING}, over {100 * FRAME_EXCESS_MAX:.0f}%"),
    ]


def weighting_problems(parts, wear, label, weighting=GATED, frame_parts=FRAME_PARTS):
    light, mid, dark, excess = split(parts, weighting, frame_parts)
    return [f"{label}: {weighting} weighting, {message}" for holds, message in rules(wear, light, mid, dark, excess) if not holds]


def print_split(parts, label, weighting, tag, frame_parts=FRAME_PARTS):
    light, mid, dark, excess = split(parts, weighting, frame_parts)
    print(f"VALUE_SPLIT {tag} {label} {weighting}: light {100 * light:.1f}% mid {100 * mid:.1f}% dark {100 * dark:.1f}% frame over {100 * excess:.1f}%")


def value_problems(glb, wear, label, parts_footprint, frame_parts=FRAME_PARTS):
    parts = sampled(parts_footprint, albedo_luminance(glb))
    print_split(parts, label, GATED, "GATED", frame_parts)
    print_split(parts, label, INFO, "INFO", frame_parts)
    return weighting_problems(parts, wear, label, GATED, frame_parts)
