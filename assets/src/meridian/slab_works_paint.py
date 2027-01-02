"""Procedural cast-concrete paint for the slab-works high poly (bake source only).

Reads the per-face `region` attribute (palette id from harvester_geo plus FOOTING and PAD from structure_kit) and layers:
honeycomb voids, formwork streaks, edge chipping, spall exposing rebar rust, soot, scorch fans, settled dust. `bake_mode`
Value nodes pick what the emission outputs: 0 base colour, 1 roughness, 2 metallic. TEAM faces end as luminance-only grey.
Written beside the harvester paint graph with only the concrete layers changed; sharing one graph is backlog issue #387.
"""

import bpy

import harvester_geo as geo
import structure_kit as kit
from harvester_paint import Graph, lin

PALETTE = {
    geo.IRON: ("3A3C3E", 0.60, 0.35),
    geo.SLAB: ("8A857B", 0.90, 0.0),
    kit.FOOTING: ("6B7178", 0.88, 0.0),
    kit.PAD: ("2E2B28", 0.92, 0.0),
    kit.GROOVE: ("6C675E", 0.95, 0.0),
    kit.BOARD_B: ("827D73", 0.90, 0.0),
    kit.BOARD_C: ("918B80", 0.90, 0.0),
    geo.SCORCH: ("26272A", 0.90, 0.0),
    geo.TEAM: (None, 0.55, 0.0),
    geo.STEEL: ("8C8A86", 0.40, 0.85),
    geo.GLASS: ("0C0B0A", 0.42, 0.0),
}
CONCRETE = (geo.SLAB, kit.FOOTING, kit.GROOVE, kit.BOARD_B, kit.BOARD_C)
WEAR_STRENGTH = {100: 0.34, 60: 0.55, 25: 0.78, 0: 0.94}
STACK_TOP = (0.75, 0.12, 1.58)
SCORCH_FANS = {
    100: [],
    60: [((0.75, 0.12, 1.5), 0.22), ((-0.55, -0.45, 0.6), 0.24), ((1.0, -0.2, 0.6), 0.2)],
    25: [((0.75, 0.12, 1.4), 0.34), ((-0.2, -0.45, 0.9), 0.3), ((0.3, 0.64, 0.7), 0.36), ((-0.9, 0.1, 1.0), 0.28)],
    0: [((0.0, 0.1, 0.5), 0.9), ((0.75, 0.1, 0.7), 0.5), ((-0.8, -0.3, 0.5), 0.5), ((0.1, -0.7, 0.2), 0.4)],
}


def build_material(wear, shaded=False, seat=None, soot_at=STACK_TOP, fans=SCORCH_FANS, wreck_team_floor=0.28, wreck_team_scale=1.0):
    mat = bpy.data.materials.new("slab_works_hp_paint")
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    g = Graph(tree)
    wt = WEAR_STRENGTH[wear]
    pos, nrm, tnrm = (g.node("ShaderNodeNewGeometry").outputs[k] for k in ("Position", "Normal", "True Normal"))
    region = g.node("ShaderNodeAttribute", attribute_name="region", attribute_type="GEOMETRY").outputs["Fac"]
    xyz = g.node("ShaderNodeSeparateXYZ")
    g.l.new(pos, xyz.inputs[0])
    z = xyz.outputs["Z"]
    up = g.vmath("DOT_PRODUCT", nrm, (0, 0, 1)).outputs["Value"]
    streak_vec = g.vmath("MULTIPLY", pos, (1.0, 1.0, 0.12)).outputs[0]

    n_coarse = g.noise(pos, 4.0, 3.0)
    n_mid = g.noise(pos, 20.0, 4.0)
    n_fine = g.noise(pos, 95.0, 2.0)
    n_streak = g.noise(streak_vec, 38.0, 3.0)
    pits = g.voronoi(pos, 150.0)

    edge_a = g.math("SUBTRACT", 1.0, g.vmath("DOT_PRODUCT", nrm, tnrm).outputs["Value"])
    bevel = g.node("ShaderNodeBevel", samples=8)
    bevel.inputs["Radius"].default_value = 0.012
    edge_b = g.math("SUBTRACT", 1.0, g.vmath("DOT_PRODUCT", bevel.outputs["Normal"], tnrm).outputs["Value"])
    edge = g.ramp(g.math("MAXIMUM", edge_a, edge_b), 0.012, 0.16)
    ao = g.node("ShaderNodeAmbientOcclusion", samples=12).outputs["AO"]
    g.n[-1].inputs["Distance"].default_value = 0.06

    is_team, is_glass = (g.is_region(region, k) for k in (geo.TEAM, geo.GLASS))
    is_pad = g.is_region(region, kit.PAD)
    concrete = g.is_region(region, CONCRETE[0])
    for key in CONCRETE[1:]:
        concrete = g.math("ADD", concrete, g.is_region(region, key), clamp=True)
    plain = g.math("SUBTRACT", 1.0, is_glass, clamp=True)
    metalish = g.math("SUBTRACT", 1.0, g.math("MAXIMUM", concrete, is_pad), clamp=True)

    base_col = g.node("ShaderNodeRGB")
    base_col.outputs[0].default_value = (0, 0, 0, 1)
    col = base_col.outputs[0]
    rough_v, metal_v = g.node("ShaderNodeValue"), g.node("ShaderNodeValue")
    rough_v.outputs[0].default_value = 0.6
    metal_v.outputs[0].default_value = 0.0
    rough, metal = rough_v.outputs[0], metal_v.outputs[0]
    for key, (hexv, r, m) in PALETTE.items():
        mask = g.is_region(region, key)
        col = g.mix(mask, col, (*(lin(hexv) if hexv else (0.6, 0.6, 0.6)), 1.0))
        rough = g.mix(mask, rough, r, "FLOAT")
        metal = g.mix(mask, metal, m, "FLOAT")

    col = g.vmath("MULTIPLY", col, g.math("MULTIPLY_ADD", n_mid, 0.45, 0.80)).outputs[0]
    col = g.vmath("MULTIPLY", col, board_grain(g, pos, up, concrete)).outputs[0]

    void = g.math("SUBTRACT", 1.0, g.ramp(pits, 0.035, 0.085))
    void = g.math("MULTIPLY", g.math("MULTIPLY", void, concrete), g.ramp(n_coarse, 0.42, 0.58))
    col = g.mix(g.math("MULTIPLY", void, 0.75), col, (*lin("3B3833"), 1.0))
    rough = g.mix(void, rough, 0.97, "FLOAT")

    frost = g.math("SUBTRACT", 1.0, g.ramp(pits, 0.04, 0.2))
    frost = g.math("MULTIPLY", frost, g.math("MULTIPLY", g.math("MULTIPLY", plain, metalish), 0.10 + 0.14 * wt))
    col = g.mix(frost, col, (0.55, 0.52, 0.46, 1.0))

    score = g.math("ADD", g.math("MULTIPLY", n_mid, 0.5), g.math("MULTIPLY", edge, 0.6))
    score = g.math("ADD", score, g.math("MULTIPLY", n_fine, 0.2))
    spall = g.ramp(score, 1.0 - wt * 0.62, 1.04 - wt * 0.62 + 0.05)
    spall = g.math("MULTIPLY", spall, g.math("MULTIPLY", plain, g.math("SUBTRACT", 1.0, is_pad)))
    under = g.mix(g.ramp(n_coarse, 0.45, 0.55), (*lin("6E6A62"), 1.0), (*lin("5E382D"), 1.0))
    col = g.mix(g.math("MULTIPLY", spall, concrete), col, under)
    rough = g.mix(spall, rough, 0.80, "FLOAT")
    metal = g.mix(spall, metal, 0.0, "FLOAT")

    chip = g.math("MULTIPLY", g.ramp(edge, 0.25, 0.7), g.ramp(g.math("ADD", n_fine, g.math("MULTIPLY", n_mid, 0.5)), 0.45 - wt * 0.3, 0.8 - wt * 0.3))
    chip = g.math("MULTIPLY", chip, g.math("MULTIPLY", plain, g.math("SUBTRACT", 1.0, is_pad)))
    col = g.mix(g.math("MULTIPLY", chip, 0.8), col, (*lin("B2ACA0"), 1.0))
    rough = g.mix(chip, rough, 0.92, "FLOAT")
    metal = g.mix(g.math("MULTIPLY", chip, metalish), metal, 1.0, "FLOAT")

    crev = g.math("MULTIPLY", g.math("SUBTRACT", 1.0, ao), 0.8)
    stain = g.math("MULTIPLY", g.ramp(n_streak, 0.5, 0.68), g.math("ADD", g.math("MULTIPLY", crev, 0.9), 0.10 + wt * 0.30))
    stain = g.math("MULTIPLY", stain, g.math("MULTIPLY", plain, g.math("SUBTRACT", 1.0, g.math("MULTIPLY", is_team, 0.7))))
    stain = g.math("MULTIPLY", stain, wt * 1.0, clamp=True)
    col = g.mix(g.math("MULTIPLY", stain, 0.55), col, (*lin("4A4540"), 1.0))
    rust = g.math("MULTIPLY", g.math("MULTIPLY", stain, metalish), 1.2, clamp=True)
    col = g.mix(rust, col, (*lin("5B3A2E"), 1.0))
    rough = g.mix(stain, rough, 0.90, "FLOAT")
    metal = g.mix(rust, metal, 0.0, "FLOAT")

    soot_d = g.dist_to(pos, soot_at)
    soot = g.math("MULTIPLY", g.math("SUBTRACT", 1.0, g.ramp(soot_d, 0.02, 0.36)), 0.8 + 0.2 * wt)
    soot = g.math("MULTIPLY", soot, g.math("MULTIPLY", plain, g.ramp(n_mid, 0.3, 0.6)))
    col = g.mix(soot, col, (*lin("161412"), 1.0))
    rough = g.mix(soot, rough, 0.95, "FLOAT")

    scorch = 0.0
    for centre, radius in fans[wear]:
        d = g.dist_to(pos, centre)
        wob = g.math("MULTIPLY", g.math("SUBTRACT", n_mid, 0.5), 0.5)
        m = g.math("SUBTRACT", 1.0, g.ramp(g.math("ADD", d, wob), radius * 0.35, radius))
        scorch = m if scorch == 0.0 else g.math("MAXIMUM", scorch, m)
    if scorch != 0.0:
        scorch = g.math("MULTIPLY", scorch, plain)
        col = g.mix(g.math("MULTIPLY", scorch, 0.92), col, (*lin("1C1A18"), 1.0))
        rough = g.mix(scorch, rough, 0.92, "FLOAT")
        metal = g.mix(scorch, metal, 0.0, "FLOAT")

    dust = g.math("MULTIPLY", g.ramp(up, 0.35, 0.9), g.math("ADD", g.math("MULTIPLY", n_mid, 0.8), 0.25))
    dust = g.math("ADD", dust, g.math("MULTIPLY", crev, 0.45))
    ground = g.math("SUBTRACT", 1.0, g.ramp(z, 0.02, 0.32))
    dust = g.math("ADD", dust, g.math("MULTIPLY", ground, 0.6))
    dust = g.math("MULTIPLY", dust, g.math("MULTIPLY", plain, 0.30 + 0.4 * wt), clamp=True)
    dust = g.math("MULTIPLY", dust, g.math("SUBTRACT", 1.0, g.math("MAXIMUM", g.math("MULTIPLY", is_team, 0.55), g.math("MULTIPLY", is_pad, 0.65))))
    col = g.mix(dust, col, (*lin("A09685"), 1.0))
    rough = g.mix(dust, rough, 0.93, "FLOAT")
    metal = g.mix(dust, metal, 0.0, "FLOAT")

    lum = g.node("ShaderNodeRGBToBW")
    g.l.new(col, lum.inputs["Color"])
    grey = g.math("MAXIMUM", g.math("MINIMUM", lum.outputs["Val"], 0.74), 0.40 if wear else wreck_team_floor)
    if not wear and wreck_team_scale != 1.0:
        grey = g.math("MULTIPLY", grey, wreck_team_scale)
    grey_col = g.node("ShaderNodeCombineColor")
    for name in ("Red", "Green", "Blue"):
        g.l.new(grey, grey_col.inputs[name])
    col = g.mix(is_team, col, grey_col.outputs["Color"])
    return finish_material(g, mat, col, rough, metal, is_team, shaded, seat)


def board_grain(g, pos, up, concrete):
    """Multiplier near 1: wave grain along the boards of board-formed concrete, on vertical faces only."""
    wave = g.node("ShaderNodeTexWave", wave_type="BANDS", bands_direction="Z", wave_profile="SIN")
    wave.inputs["Scale"].default_value = 150.0
    wave.inputs["Distortion"].default_value = 3.0
    wave.inputs["Detail"].default_value = 2.0
    g.l.new(pos, wave.inputs["Vector"])
    vertical = g.math("SUBTRACT", 1.0, g.ramp(g.math("ABSOLUTE", up), 0.3, 0.6))
    strength = g.math("MULTIPLY", vertical, concrete)
    return g.math("ADD", 1.0, g.math("MULTIPLY", g.math("MULTIPLY_ADD", wave.outputs["Fac"], 0.24, -0.12), strength))


def finish_material(g, mat, col, rough, metal, is_team, shaded, seat):
    if shaded:
        if seat:
            bw = g.node("ShaderNodeRGBToBW")
            g.l.new(col, bw.inputs["Color"])
            scale = g.math("DIVIDE", bw.outputs["Val"], 0.6)
            col = g.mix(is_team, col, g.vmath("MULTIPLY", (*lin(seat),), scale).outputs[0])
        bsdf = g.node("ShaderNodeBsdfPrincipled")
        g.l.new(col, bsdf.inputs["Base Color"])
        g.l.new(rough, bsdf.inputs["Roughness"])
        g.l.new(metal, bsdf.inputs["Metallic"])
        result = g.node("ShaderNodeOutputMaterial")
        g.l.new(bsdf.outputs["BSDF"], result.inputs["Surface"])
        return mat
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
