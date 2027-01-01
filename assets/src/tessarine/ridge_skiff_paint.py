"""Procedural painted-and-weathered shader for the ridge skiff high poly (bake source only).

Reads the per-face `region` attribute (ridge_skiff_geo palette ids) and layers: canvas weave and seams, windward bleach, spar
edge chipping, rust wash, muzzle soot, scorch fans and settled dust. `bake_rough` and `bake_metal` Value nodes pick what the
emission outputs: 0 base colour, 1 roughness, 2 metallic. TEAM faces end as luminance-only grey, range 0.45 to 0.75.
Dust and bleach on canvas drift at most `ridge_skiff_colour.CANVAS_DRIFT` (CIEDE2000) from the canvas base, so the canvas
keeps its margin against sand (chapter 11 section 3); the drift never falls below `DRIFT_FLOOR`, so the skin is the lighter dust
shade everywhere and stays over the 0.35 luminance of the value split.
"""

import bpy

import ridge_skiff_colour as colour
import ridge_skiff_geo as geo
from harvester_paint import Graph, lin

PALETTE = {
    geo.SPAR: (colour.PALETTE["spar"], 0.55, 0.25),
    geo.CANVAS: (colour.PALETTE["canvas"], 0.95, 0.0),
    geo.CORD: (colour.PALETTE["cord"], 0.80, 0.0),
    geo.STEEL: (colour.PALETTE["steel"], 0.40, 0.85),
    geo.RUST: (colour.PALETTE["rust"], 0.85, 0.0),
    geo.SAGE: (colour.PALETTE["sage"], 0.92, 0.0),
    geo.SALT: (colour.PALETTE["salt"], 0.90, 0.0),
    geo.SCORCH: (colour.PALETTE["scorch"], 0.90, 0.0),
    geo.TEAM: (None, 0.90, 0.0),
    geo.TEAM_HEM: (None, 0.90, 0.0),
}
DRIFT_FLOOR = 0.6
TEAM_GREY = 0.60
TEAM_HEM_GREY = 0.72
TEAM_FLOOR = {100: 0.46, 60: 0.46, 25: 0.46, 0: 0.22}
TEAM_CEILING = 0.74
WEAR_STRENGTH = {100: 0.42, 60: 0.62, 25: 0.80, 0: 0.94}
MUZZLE = (0.0, geo.MUZZLE_Y, geo.BARREL_Z)
SCORCH_FANS = {
    100: [],
    60: [((0.0, -0.45, 0.25), 0.18), ((-0.16, 0.35, 0.4), 0.16)],
    25: [((0.0, -0.45, 0.25), 0.24), ((-0.16, 0.35, 0.4), 0.2), ((0.27, 0.2, 0.3), 0.18)],
    0: [((0.0, -0.3, 0.3), 0.5), ((0.0, 0.3, 0.4), 0.4), ((0.27, 0.0, 0.3), 0.3), ((-0.27, 0.0, 0.3), 0.3)],
}


def weave(g, pos):
    """Plain-weave cloth: crossed bands on every axis pair, so any face orientation carries a lattice."""
    bands = []
    for axis in ("X", "Y", "Z"):
        node = g.node("ShaderNodeTexWave", wave_type="BANDS", bands_direction=axis, wave_profile="SIN")
        node.inputs["Scale"].default_value = 70.0
        node.inputs["Distortion"].default_value = 0.0
        g.l.new(pos, node.inputs["Vector"])
        bands.append(node.outputs["Fac"])
    cross = g.math("ADD", g.math("MULTIPLY", bands[0], bands[1]), g.math("ADD", g.math("MULTIPLY", bands[1], bands[2]), g.math("MULTIPLY", bands[2], bands[0])))
    return g.math("MULTIPLY", cross, 0.33, clamp=True)


def seam_lines(g, pos):
    """Sewn seams every 0.25 tile along each axis."""
    xyz = g.node("ShaderNodeSeparateXYZ")
    g.l.new(pos, xyz.inputs[0])
    lines = 0.0
    for axis in ("X", "Y", "Z"):
        cell = g.math("FRACT", g.math("MULTIPLY", xyz.outputs[axis], 4.0))
        line = g.math("SUBTRACT", 1.0, g.ramp(cell, 0.0, 0.035))
        lines = line if lines == 0.0 else g.math("MAXIMUM", lines, line)
    return lines


def band(g, coordinate, centre, half):
    offset = g.math("ABSOLUTE", g.math("SUBTRACT", coordinate, centre))
    return g.math("SUBTRACT", 1.0, g.ramp(offset, half * 0.7, half))


def lashings(g, xyz):
    """Cord wraps where the frame is tied: round each runner near the sponson lashings and round the mast."""
    x, y, z = xyz.outputs["X"], xyz.outputs["Y"], xyz.outputs["Z"]
    side = g.ramp(g.math("ABSOLUTE", x), 0.10, 0.12)
    runner_wraps = g.math("MAXIMUM", band(g, y, -0.08, 0.02), band(g, y, 0.20, 0.02))
    middle = g.math("SUBTRACT", 1.0, side)
    mast_wraps = g.math("MAXIMUM", band(g, z, 0.31, 0.016), band(g, z, 0.44, 0.016))
    return g.math("MAXIMUM", g.math("MULTIPLY", runner_wraps, side), g.math("MULTIPLY", mast_wraps, middle))


def base_layers(g, region, pos):
    base_col = g.node("ShaderNodeRGB")
    base_col.outputs[0].default_value = (0, 0, 0, 1)
    col = base_col.outputs[0]
    rough_v, metal_v = g.node("ShaderNodeValue"), g.node("ShaderNodeValue")
    rough_v.outputs[0].default_value, metal_v.outputs[0].default_value = 0.6, 0.0
    rough, metal = rough_v.outputs[0], metal_v.outputs[0]
    for key, (hexv, r, m) in PALETTE.items():
        mask = g.is_region(region, key)
        grey = TEAM_HEM_GREY if key == geo.TEAM_HEM else TEAM_GREY
        c = lin(hexv) if hexv else (grey, grey, grey)
        col = g.mix(mask, col, (*c, 1.0))
        rough = g.mix(mask, rough, r, "FLOAT")
        metal = g.mix(mask, metal, m, "FLOAT")
    return col, rough, metal


def build_material(wear, shaded=False, seat=None):
    mat = bpy.data.materials.new("ridge_skiff_hp_paint")
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    g = Graph(tree)
    wt = WEAR_STRENGTH[wear]
    geom = g.node("ShaderNodeNewGeometry")
    pos, nrm, tnrm = geom.outputs["Position"], geom.outputs["Normal"], geom.outputs["True Normal"]
    region = g.node("ShaderNodeAttribute", attribute_name="region", attribute_type="GEOMETRY").outputs["Fac"]
    xyz = g.node("ShaderNodeSeparateXYZ")
    g.l.new(pos, xyz.inputs[0])
    z = xyz.outputs["Z"]
    west = g.vmath("DOT_PRODUCT", nrm, (-1, 0, 0.3)).outputs["Value"]
    up = g.vmath("DOT_PRODUCT", nrm, (0, 0, 1)).outputs["Value"]
    n_mid, n_fine = g.noise(pos, 24.0, 4.0), g.noise(pos, 110.0, 2.0)
    n_streak = g.noise(g.vmath("MULTIPLY", pos, (1.0, 1.0, 0.1)).outputs[0], 45.0, 3.0)

    edge_a = g.math("SUBTRACT", 1.0, g.vmath("DOT_PRODUCT", nrm, tnrm).outputs["Value"])
    bevel = g.node("ShaderNodeBevel", samples=8)
    bevel.inputs["Radius"].default_value = 0.010
    edge_b = g.math("SUBTRACT", 1.0, g.vmath("DOT_PRODUCT", bevel.outputs["Normal"], tnrm).outputs["Value"])
    edge = g.ramp(g.math("MAXIMUM", edge_a, edge_b), 0.012, 0.16)
    ao = g.node("ShaderNodeAmbientOcclusion", samples=12).outputs["AO"]
    g.n[-1].inputs["Distance"].default_value = 0.06

    is_team = g.math("MAXIMUM", g.is_region(region, geo.TEAM), g.is_region(region, geo.TEAM_HEM))
    is_canvas = g.is_region(region, geo.CANVAS)
    is_cloth = g.math("MAXIMUM", g.math("MAXIMUM", is_canvas, g.is_region(region, geo.SAGE)), g.math("MAXIMUM", is_team, g.is_region(region, geo.SALT)))
    is_frame = g.math("MAXIMUM", g.is_region(region, geo.SPAR), g.is_region(region, geo.STEEL))

    col, rough, metal = base_layers(g, region, pos)

    crev = g.math("MULTIPLY", g.math("SUBTRACT", 1.0, ao), 0.8)
    bleach = g.math("MULTIPLY", g.ramp(west, 0.1, 0.9), g.math("ADD", g.math("MULTIPLY", n_mid, 0.6), 0.3))
    drift = g.math("MULTIPLY_ADD", g.math("MAXIMUM", bleach, g.math("MULTIPLY", g.ramp(up, 0.3, 0.9), 0.5)), 0.4, DRIFT_FLOOR, clamp=True)
    col = g.mix(g.math("MULTIPLY", drift, is_canvas), col, (*lin(colour.CANVAS_DUST), 1.0))
    rough = g.mix(g.math("MULTIPLY", drift, is_canvas), rough, 0.97, "FLOAT")
    cloth_tone = g.math("SUBTRACT", g.math("MULTIPLY_ADD", weave(g, pos), 0.03, 0.97), g.math("MULTIPLY", seam_lines(g, pos), 0.06))
    col = g.mix(is_cloth, col, g.vmath("MULTIPLY", col, cloth_tone).outputs[0])

    chip = g.math("MULTIPLY", g.ramp(edge, 0.25, 0.7), g.ramp(g.math("ADD", n_fine, g.math("MULTIPLY", n_mid, 0.5)), 0.45 - wt * 0.35, 0.8 - wt * 0.35))
    chip = g.math("MULTIPLY", chip, is_frame)
    col = g.mix(chip, col, (*lin("8A8880"), 1.0))
    rough = g.mix(chip, rough, 0.34, "FLOAT")
    metal = g.mix(chip, metal, 1.0, "FLOAT")

    wraps = g.math("MULTIPLY", lashings(g, xyz), is_frame)
    col = g.mix(wraps, col, (*lin(colour.PALETTE["cord"]), 1.0))
    rough = g.mix(wraps, rough, 0.80, "FLOAT")
    metal = g.mix(wraps, metal, 0.0, "FLOAT")

    rust_m = g.math("MULTIPLY", g.ramp(n_streak, 0.52, 0.66), g.math("ADD", g.math("MULTIPLY", crev, 0.9), 0.15 + wt * 0.35))
    rust_m = g.math("MULTIPLY", g.math("MULTIPLY", rust_m, is_frame), wt * 1.2, clamp=True)
    col = g.mix(rust_m, col, (*lin(colour.PALETTE["rust"]), 1.0))
    rough = g.mix(rust_m, rough, 0.86, "FLOAT")
    metal = g.mix(rust_m, metal, 0.0, "FLOAT")

    soot = g.math("MULTIPLY", g.math("SUBTRACT", 1.0, g.ramp(g.dist_to(pos, MUZZLE), 0.03, 0.16)), g.ramp(n_mid, 0.3, 0.6))
    col = g.mix(g.math("MULTIPLY", soot, g.math("SUBTRACT", 1.0, is_team)), col, (*lin("161412"), 1.0))

    scorch = 0.0
    for centre, radius in SCORCH_FANS[wear]:
        d = g.dist_to(pos, centre)
        wob = g.math("MULTIPLY", g.math("SUBTRACT", n_mid, 0.5), 0.5)
        m = g.math("SUBTRACT", 1.0, g.ramp(g.math("ADD", d, wob), radius * 0.35, radius))
        scorch = m if scorch == 0.0 else g.math("MAXIMUM", scorch, m)
    if scorch != 0.0:
        col = g.mix(g.math("MULTIPLY", scorch, 0.92), col, (*lin(colour.PALETTE["scorch"]), 1.0))
        rough = g.mix(scorch, rough, 0.92, "FLOAT")
        metal = g.mix(scorch, metal, 0.0, "FLOAT")

    ground = g.math("SUBTRACT", 1.0, g.ramp(z, 0.02, 0.28))
    dust_weight = g.math("SUBTRACT", 1.0, g.math("MAXIMUM", is_canvas, g.math("MULTIPLY", is_frame, 0.75)))
    dust = g.math("MULTIPLY", g.math("ADD", g.math("MULTIPLY", ground, 0.7), g.math("MULTIPLY", crev, 0.5)), dust_weight, clamp=True)
    col = g.mix(g.math("MULTIPLY", dust, 0.5 + 0.3 * wt), col, (*lin("8F8676"), 1.0))

    lum = g.node("ShaderNodeRGBToBW")
    g.l.new(col, lum.inputs["Color"])
    team_lum = g.math("MAXIMUM", g.math("MINIMUM", lum.outputs["Val"], TEAM_CEILING), TEAM_FLOOR[wear])
    grey_col = g.node("ShaderNodeCombineColor")
    for name in ("Red", "Green", "Blue"):
        g.l.new(team_lum, grey_col.inputs[name])
    col = g.mix(is_team, col, grey_col.outputs["Color"])

    if shaded:
        return shaded_material(mat, g, col, rough, metal, is_team, seat)
    return bake_material(mat, g, col, rough, metal)


def shaded_material(mat, g, col, rough, metal, is_team, seat):
    if seat:
        bw = g.node("ShaderNodeRGBToBW")
        g.l.new(col, bw.inputs["Color"])
        tinted = g.vmath("MULTIPLY", (*lin(seat),), g.math("DIVIDE", bw.outputs["Val"], TEAM_GREY)).outputs[0]
        col = g.mix(is_team, col, tinted)
    bsdf = g.node("ShaderNodeBsdfPrincipled")
    g.l.new(col, bsdf.inputs["Base Color"])
    g.l.new(rough, bsdf.inputs["Roughness"])
    g.l.new(metal, bsdf.inputs["Metallic"])
    result = g.node("ShaderNodeOutputMaterial")
    g.l.new(bsdf.outputs["BSDF"], result.inputs["Surface"])
    return mat


def bake_material(mat, g, col, rough, metal):
    mode_r, mode_m = g.node("ShaderNodeValue"), g.node("ShaderNodeValue")
    mode_r.name, mode_m.name = "bake_rough", "bake_metal"
    rgb_r, rgb_m = g.node("ShaderNodeCombineColor"), g.node("ShaderNodeCombineColor")
    for node, v in ((rgb_r, rough), (rgb_m, metal)):
        for name in ("Red", "Green", "Blue"):
            g.l.new(v, node.inputs[name])
    out = g.mix(mode_r.outputs[0], col, rgb_r.outputs["Color"])
    out = g.mix(mode_m.outputs[0], out, rgb_m.outputs["Color"])
    emit = g.node("ShaderNodeEmission")
    g.l.new(out, emit.inputs["Color"])
    result = g.node("ShaderNodeOutputMaterial")
    g.l.new(emit.outputs["Emission"], result.inputs["Surface"])
    return mat
