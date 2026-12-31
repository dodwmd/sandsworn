"""Procedural scoured-hide shader for the sandwyrm high poly (bake source only).

Reads the per-face `region` attribute (palette id from sandwyrm_geo) and layers: banded hide tone, scour streaks, grit
pits, edge chips down to pale tissue, settled dust, sand caked near the ground, scar lines, and bleaching on the carcass.
The `bake_rough` Value node picks what the emission outputs: 0 base colour, 1 roughness (the hide is never metallic).
There is no TEAM zone and no faction colour: the palette is the world layer (chapter 01 sections 4.6 and 6.1).
"""

import bpy

import sandwyrm_geo as geo
from harvester_paint import Graph, lin

PALETTE = {
    geo.HIDE: ("7A6A58", 0.88),
    geo.RIDGE: ("5C5042", 0.92),
    geo.TISSUE: ("B89A82", 0.62),
    geo.TOOTH: ("D8CDBA", 0.45),
    geo.SAND: ("DFBF80", 0.97),
    geo.SHADOW: ("A98C5E", 0.97),
    geo.RAW: ("80584A", 0.55),
}
WEAR_STRENGTH = {100: 0.45, 60: 0.6, 25: 0.78, 0: 0.95}
BLEACH = {100: 0.0, 60: 0.0, 25: 0.0, 0: 0.7}
SCARS = {100: 0.0, 60: 0.8, 25: 1.0, 0: 1.0}


def build_material(wear, shaded=False):
    mat = bpy.data.materials.new("sandwyrm_hp_paint")
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    g = Graph(tree)
    strength = WEAR_STRENGTH[wear]
    geom = g.node("ShaderNodeNewGeometry")
    pos, nrm, tnrm = geom.outputs["Position"], geom.outputs["Normal"], geom.outputs["True Normal"]
    region = g.node("ShaderNodeAttribute", attribute_name="region", attribute_type="GEOMETRY").outputs["Fac"]
    xyz = g.node("ShaderNodeSeparateXYZ")
    g.l.new(pos, xyz.inputs[0])
    z = xyz.outputs["Z"]
    up = g.vmath("DOT_PRODUCT", nrm, (0, 0, 1)).outputs["Value"]
    streak_vec = g.vmath("MULTIPLY", pos, (1.0, 0.18, 1.0)).outputs[0]

    n_coarse = g.noise(pos, 4.0, 3.0)
    n_mid = g.noise(pos, 22.0, 4.0)
    n_fine = g.noise(pos, 120.0, 2.0)
    n_streak = g.noise(streak_vec, 40.0, 3.0)
    pits = g.voronoi(pos, 90.0)

    edge_a = g.math("SUBTRACT", 1.0, g.vmath("DOT_PRODUCT", nrm, tnrm).outputs["Value"])
    bevel = g.node("ShaderNodeBevel", samples=8)
    bevel.inputs["Radius"].default_value = 0.014
    edge_b = g.math("SUBTRACT", 1.0, g.vmath("DOT_PRODUCT", bevel.outputs["Normal"], tnrm).outputs["Value"])
    edge = g.ramp(g.math("MAXIMUM", edge_a, edge_b), 0.01, 0.14)
    ao = g.node("ShaderNodeAmbientOcclusion", samples=12).outputs["AO"]
    g.n[-1].inputs["Distance"].default_value = 0.08

    is_sand = g.math("MAXIMUM", g.is_region(region, geo.SAND), g.is_region(region, geo.SHADOW))
    is_hide = g.math("MAXIMUM", g.is_region(region, geo.HIDE), g.is_region(region, geo.RIDGE))
    not_sand = g.math("SUBTRACT", 1.0, is_sand, clamp=True)

    base_col = g.node("ShaderNodeRGB")
    base_col.outputs[0].default_value = (0, 0, 0, 1)
    col = base_col.outputs[0]
    rough_v = g.node("ShaderNodeValue")
    rough_v.outputs[0].default_value = 0.8
    rough = rough_v.outputs[0]
    for key, (hexv, r) in PALETTE.items():
        mask = g.is_region(region, key)
        col = g.mix(mask, col, (*lin(hexv), 1.0))
        rough = g.mix(mask, rough, r, "FLOAT")

    tint = g.math("MULTIPLY_ADD", n_mid, 0.3, 0.68)
    col = g.vmath("MULTIPLY", col, tint).outputs[0]

    band = g.math("MULTIPLY", g.ramp(n_coarse, 0.4, 0.62), g.math("MULTIPLY", is_hide, 0.25))
    col = g.mix(band, col, (*lin("4E4234"), 1.0))

    streak = g.math("MULTIPLY", g.ramp(n_streak, 0.5, 0.68), g.math("MULTIPLY", is_hide, 0.35 + 0.3 * strength))
    col = g.mix(streak, col, (*lin("A59680"), 1.0))
    rough = g.mix(streak, rough, 0.96, "FLOAT")

    pit = g.math("SUBTRACT", 1.0, g.ramp(pits, 0.03, 0.17))
    pit = g.math("MULTIPLY", pit, g.math("MULTIPLY", is_hide, 0.45 + 0.3 * strength))
    col = g.mix(pit, col, (*lin("3A3026"), 1.0))
    rough = g.mix(pit, rough, 0.97, "FLOAT")

    chip_noise = g.math("ADD", n_fine, g.math("MULTIPLY", n_mid, 0.5))
    chip = g.math("MULTIPLY", g.ramp(edge, 0.25, 0.7), g.ramp(chip_noise, 0.5 - strength * 0.3, 0.85 - strength * 0.3))
    chip = g.math("MULTIPLY", chip, is_hide)
    col = g.mix(chip, col, (*lin("D3C3A8"), 1.0))
    rough = g.mix(chip, rough, 0.5, "FLOAT")

    scar = g.math("MULTIPLY", g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", n_streak, 0.5)), 0.03, 0.0), is_hide)
    scar = g.math("MULTIPLY", scar, SCARS[wear] * 0.8)
    col = g.mix(scar, col, (*lin("C9B8A2"), 1.0))

    crev = g.math("MULTIPLY", g.math("SUBTRACT", 1.0, ao), 0.9)
    dust = g.math("MULTIPLY", g.ramp(up, 0.3, 0.9), g.math("ADD", g.math("MULTIPLY", n_mid, 0.7), 0.2))
    dust = g.math("ADD", dust, g.math("MULTIPLY", crev, 0.5))
    ground = g.math("SUBTRACT", 1.0, g.ramp(z, 0.02, 0.28))
    dust = g.math("ADD", dust, g.math("MULTIPLY", ground, 0.6))
    dust = g.math("MULTIPLY", dust, g.math("MULTIPLY", not_sand, 0.12 + 0.2 * strength), clamp=True)
    col = g.mix(dust, col, (*lin("C7AD7C"), 1.0))
    rough = g.mix(dust, rough, 0.96, "FLOAT")

    ripple = g.math("MULTIPLY", g.ramp(n_streak, 0.45, 0.6), g.math("MULTIPLY", is_sand, 0.25))
    col = g.mix(ripple, col, (*lin("B99B62"), 1.0))
    bleach = g.math("MULTIPLY", g.math("MULTIPLY", is_hide, BLEACH[wear]), g.ramp(g.math("ADD", n_coarse, 0.25), 0.25, 0.8))
    col = g.mix(bleach, col, (*lin("C2B49A"), 1.0))

    if shaded:
        bsdf = g.node("ShaderNodeBsdfPrincipled")
        g.l.new(col, bsdf.inputs["Base Color"])
        g.l.new(rough, bsdf.inputs["Roughness"])
        result = g.node("ShaderNodeOutputMaterial")
        g.l.new(bsdf.outputs["BSDF"], result.inputs["Surface"])
        return mat
    mode_r = g.node("ShaderNodeValue")
    mode_r.name = "bake_rough"
    rgb_r = g.node("ShaderNodeCombineColor")
    for name in ("Red", "Green", "Blue"):
        g.l.new(rough, rgb_r.inputs[name])
    out = g.mix(mode_r.outputs[0], col, rgb_r.outputs["Color"])
    emit = g.node("ShaderNodeEmission")
    g.l.new(out, emit.inputs["Color"])
    result = g.node("ShaderNodeOutputMaterial")
    g.l.new(emit.outputs["Emission"], result.inputs["Surface"])
    return mat
