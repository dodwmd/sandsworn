"""Baked-map checks for the Tessarine medium tank GLBs: canvas distance from sand, untagged cloth at the wreck, wear G.

The readers and the TEAM grey, amber and wear G rules are the harvester's (tess_harvester_maps_check); this module names the tank's
cloth nodes and measures the canvas and the wreck cloth on them. Pure numpy.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import tess_color as color
import tess_harvester_maps_check as maps
import tess_palette as pal

PREFIX = "medium_tank_"
CANVAS_NODES = tuple(PREFIX + name for name in ("roof", "flap_L", "flap_R", "rear_cloth"))
WRECK_CLOTH_NODES = tuple(PREFIX + name for name in ("roof", "stowage_L", "stowage_R", "track_FL", "track_FR", "track_BL", "track_BR", "hatch_cmd", "hatch_ldr"))
WRECK_CLOTH_MAX = maps.WRECK_CLOTH_MAX


def canvas_texels(glb):
    """sRGB texels of the visible untagged canvas, without the salt seam tape (its own palette colour, luminance 0.75)."""
    texels = maps.Maps(glb).base_colour()[maps.node_texels(glb, CANVAS_NODES, team=False)]
    return texels[maps.luminance(maps.srgb_to_linear(texels)) < maps.TAPE_LUMINANCE]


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
    """Messages when a visible untagged texel of a node that carried cloth is brighter than scorch at the wreck."""
    names = [n for n in WRECK_CLOTH_NODES if glb.has(n)]
    mask = maps.eroded(maps.node_texels(glb, names, team=False))
    texels = maps.srgb_to_linear(maps.Maps(glb).base_colour()[mask])
    brightest = float(maps.luminance(texels).max())
    return [f"untagged texel luminance {brightest:.3f} above {WRECK_CLOTH_MAX}"] if brightest > WRECK_CLOTH_MAX else []


def amber_count(glb):
    return maps.amber_pixels(maps.Maps(glb).base_colour())


def occlusion(glb):
    """(512, 512) occlusion, the red channel of the ORM map."""
    doc = glb.doc
    index = doc["materials"][0]["occlusionTexture"]["index"]
    view = doc["bufferViews"][doc["images"][doc["textures"][index]["source"]]["bufferView"]]
    start = view.get("byteOffset", 0)
    return maps.png_reader.decode_png(glb.blob[start : start + view["byteLength"]])[..., 0] / 255.0


def albedo_before_ao(glb, ao_strength=0.45):
    """sRGB albedo with the bake's AO multiply undone on the encoded texel: base / (1 - 0.45 x (1 - ORM red)), as chapter 20 packs it."""
    base = maps.Maps(glb).base_colour()
    return np.clip(base / (1.0 - ao_strength * (1.0 - occlusion(glb)))[..., None], 0.0, 1.0)
