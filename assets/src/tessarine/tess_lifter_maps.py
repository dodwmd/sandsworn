"""Baked-map rules of the Tessarine lifter GLBs: canvas distance from sand and the palette, amber, TEAM grey, wreck cloth, wear G.

Built on the harvester's map readers (tess_harvester_maps_check: Maps, node_texels, eroded, team_grey_problems, amber_pixels,
corner_wear); only the node lists and the wear bands are the lifter's. Used by tess_lifter_check; pure numpy.
"""

import lifter_wear as wearing
import tess_color as color
import tess_harvester_maps_check as maps
import tess_palette as pal

PREFIX = "lifter_"
CANVAS_NODES = tuple(PREFIX + name for name in ("guard_FL", "guard_FR", "guard_BL", "guard_BR", "cab", "net", "shade", "stern", "rotor_FL", "rotor_FR", "rotor_BL", "rotor_BR"))
CLOTH_NODES = CANVAS_NODES
TAPE_LUMINANCE = maps.TAPE_LUMINANCE
WRECK_CLOTH_MAX = maps.WRECK_CLOTH_MAX
team_grey_problems = maps.team_grey_problems
amber_pixels = maps.amber_pixels
corner_wear = maps.corner_wear


def canvas_texels(glb):
    """sRGB texels of the visible untagged cloth, without the salt seam tape (its own palette colour, luminance 0.75)."""
    mask = maps.node_texels(glb, CANVAS_NODES, team=False)
    texels = maps.Maps(glb).base_colour()[mask]
    return texels[maps.luminance(maps.srgb_to_linear(texels)) < TAPE_LUMINANCE]


def canvas_mean(glb):
    """Mean canvas colour, averaged in linear light as the GPU mip chain sees it."""
    return maps.linear_to_srgb(maps.srgb_to_linear(canvas_texels(glb)).mean(axis=0))


def canvas_distances(glb):
    """CIEDE2000 of the mean canvas albedo to each sand swatch and to the palette canvas, and the mean itself."""
    mean = canvas_mean(glb)
    lab = color.to_lab(mean)
    sand = {hex_: float(color.delta_e_2000(lab, color.to_lab(pal.hex_rgb(hex_)))) for hex_ in pal.SAND}
    base = float(color.delta_e_2000(lab, color.to_lab(pal.hex_rgb(pal.HEX[pal.CANVAS]))))
    return sand, base, mean


def wreck_cloth_problems(glb):
    """Messages when an untagged texel of a cloth node at the wreck is brighter than scorch (chapter 11 section 5: no untagged cloth survives)."""
    texels = maps.srgb_to_linear(maps.Maps(glb).base_colour()[maps.eroded(maps.node_texels(glb, CLOTH_NODES, team=False))])
    brightest = float(maps.luminance(texels).max())
    return [f"untagged texel luminance {brightest:.3f} above {WRECK_CLOTH_MAX}"] if brightest > WRECK_CLOTH_MAX else []


def wear_problems(glb, wear):
    """Messages when the non-TEAM wear G mean leaves its band or the TEAM corners are not at least TEAM_DROP_MIN lower."""
    plain, team = corner_wear(glb)
    low, high = wearing.BANDS[wear]
    problems = []
    if not low <= plain <= high:
        problems.append(f"non-TEAM wear G mean {plain:.3f} outside {low:.2f}-{high:.2f}")
    if team is not None and plain - team < wearing.TEAM_DROP_MIN:
        problems.append(f"TEAM wear G {team:.3f} is only {plain - team:.3f} below the rest")
    return problems


def mean_wear_by_state(models):
    return {wear: round(float(corner_wear(glb)[0]), 3) for wear, glb in models.items()}
