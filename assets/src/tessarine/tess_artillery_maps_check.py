"""Baked-map checks for the Tessarine artillery GLBs: canvas distance from sand, untagged cloth at the wreck, wear G.

python3 tess_artillery_maps_check.py <glb>   prints the canvas mean, its distance to the palette canvas and the distance per node.

The readers and the TEAM grey, amber and wear G rules are the harvester's (tess_harvester_maps_check); this module names the artillery's
cloth nodes and measures the canvas and the wreck cloth on them. Pure numpy.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import meridian_bulwark_tank_check as kit
import tess_buggy_value_check as camera
import tess_color as color
import tess_harvester_maps_check as maps
import tess_palette as pal

PREFIX = "artillery_"
CANVAS_NODES = tuple(PREFIX + name for name in ("track_FL", "track_FR", "track_BL", "track_BR", "pedestal_L", "pedestal_R", "foot_L", "foot_R", "bin", "plate", "shield", "apron", "tarp", "barrel", "roof", "cheek_L", "cheek_R"))
WRECK_CLOTH_NODES = tuple(PREFIX + name for name in ("plate", "roof", "cheek_L", "cheek_R", "bin", "foot_L", "foot_R", "pedestal_L", "pedestal_R", "track_FL", "track_FR", "track_BL", "track_BR"))
WRECK_CLOTH_MAX = maps.WRECK_CLOTH_MAX
CANVAS_PRE_AO = (0.3, 0.7)
PALETTE_DELTA_E_MAX = 3.0


def canvas_samples(glb):
    """(sRGB texels of the canvas samples, weights, names of their nodes): the camera-visible canvas of the whole model.

    Every triangle is read at the 36 barycentric points of the scout buggy's value sampler and weighted by the area the camera
    sees of it (tess_infantry_visible, occlusion included), so a canvas face behind another one counts for nothing and the shipped
    (AO included) texels are averaged as they are seen. A sample is canvas when its pre-AO luminance is in CANVAS_PRE_AO, which
    tells it from painted iron and steel (0.2 and under) and from salt seam tape (0.75), on a triangle of a node that carries canvas by design (the frame tubes and the cradle rails do not) that is not TEAM."""
    surf = camera.surface(glb)
    rows, cols = camera.texel_positions(surf.uvs)
    painted = maps.luminance(maps.srgb_to_linear(albedo_before_ao(glb)))[rows, cols]
    names = np.concatenate([[glb.nodes[i]["name"]] * len(kit.world_triangles(glb, i)) for i in glb.mesh_nodes()])
    canvas = (painted >= CANVAS_PRE_AO[0]) & (painted < CANVAS_PRE_AO[1]) & ~surf.team[:, None] & np.isin(names, CANVAS_NODES)[:, None]
    weights = surf.weight[:, None] * canvas
    return maps.Maps(glb).base_colour()[rows, cols], weights, names


def mean_of(texels, weights):
    """Mean colour of weighted sRGB samples, averaged in linear light as the GPU mip chain sees it."""
    linear = maps.srgb_to_linear(texels)
    return maps.linear_to_srgb((linear * weights[..., None]).sum(axis=(0, 1)) / max(weights.sum(), 1e-12))


def canvas_mean(glb):
    texels, weights, _ = canvas_samples(glb)
    return mean_of(texels, weights)


def canvas_distances(glb):
    """CIEDE2000 of the mean canvas albedo to each sand swatch and to the palette canvas, and the mean itself."""
    mean = canvas_mean(glb)
    lab = color.to_lab(mean)
    sand = {hex_: float(color.delta_e_2000(lab, color.to_lab(pal.hex_rgb(hex_)))) for hex_ in pal.SAND}
    base = float(color.delta_e_2000(lab, color.to_lab(pal.hex_rgb(pal.HEX[pal.CANVAS]))))
    return sand, base, mean


def node_distances(glb):
    """{node: (share of the canvas area, CIEDE2000 of its canvas mean to the palette canvas)}, for the nodes with canvas."""
    texels, weights, names = canvas_samples(glb)
    canvas = color.to_lab(pal.hex_rgb(pal.HEX[pal.CANVAS]))
    out = {}
    for name in dict.fromkeys(names):
        mine = weights[names == name]
        if mine.sum() > 0:
            out[name] = (float(mine.sum() / weights.sum()), float(color.delta_e_2000(color.to_lab(mean_of(texels[names == name], mine)), canvas)))
    return out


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


def main():
    glb = kit.Glb(sys.argv[1])
    _, palette, mean = canvas_distances(glb)
    print(f"canvas mean {np.round(mean, 3)} CIEDE2000 {palette:.2f} from the palette canvas")
    for name, (share, distance) in node_distances(glb).items():
        print(f"  {name[len(PREFIX):]:12s} {100 * share:5.1f}% of the canvas at {distance:.1f}")
    sys.exit(1 if palette > PALETTE_DELTA_E_MAX else 0)


if __name__ == "__main__":
    main()
