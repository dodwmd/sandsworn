"""Procedural painted-and-weathered shader for the infantry high polys (bake source only).

Reads the per-face `region` attribute (palette id from harvester_geo) and layers: enamel spall, edge
chipping, rust streaks, soot, scorch fans, settled dust, storm frosting. `bake_mode` Value nodes pick
what the emission outputs: 0 base colour, 1 roughness, 2 metallic. TEAM faces end as luminance-only grey.
A `Look` carries everything a house changes (palette, the soft regions that never chip, spall or rust, weathering colours,
soot and scorch placement, the AO strength of the base map, a luminance ceiling per region, the grey range of the TEAM zone at
the wreck); MERIDIAN is the look of both Meridian figures.
"""

from dataclasses import dataclass

import bpy

import harvester_geo as geo
from harvester_paint import Graph, lin

PALETTE = {
    geo.IRON: ("3A3C3E", 0.60, 0.35),
    geo.OXIDE: ("6A4034", 0.80, 0.0),
    geo.SLAG: ("4A5648", 0.55, 0.0),
    geo.LIME: ("CBC4B0", 0.85, 0.0),
    geo.SCORCH: ("26272A", 0.90, 0.0),
    geo.TEAM: (None, 0.55, 0.0),
    geo.RUBBER: ("242322", 0.92, 0.0),
    geo.STEEL: ("8C8A86", 0.40, 0.85),
    geo.GLASS: ("0C0B0A", 0.42, 0.0),
}
WEAR_STRENGTH = {100: 0.42, 60: 0.62, 25: 0.80, 0: 0.94}
SOOT_CENTRE = {"infantry": (0.175, 0.24, 0.46), "meridian-rampart-guard": (0.0, 0.25, 0.76)}
SCORCH_FANS = {
    "infantry": {
        100: [],
        60: [((-0.1, -0.1, 0.55), 0.14), ((0.12, 0.1, 0.35), 0.12)],
        25: [((-0.1, -0.1, 0.55), 0.2), ((0.12, 0.1, 0.35), 0.18), ((0.0, 0.1, 0.7), 0.14)],
        0: [((0.0, 0.0, 0.4), 0.4), ((0.0, 0.15, 0.2), 0.3)],
    },
    "meridian-rampart-guard": {
        100: [],
        60: [((-0.12, 0.24, 0.5), 0.16), ((0.14, 0.24, 0.3), 0.14)],
        25: [((-0.12, 0.24, 0.5), 0.24), ((0.14, 0.24, 0.3), 0.2), ((0.0, 0.2, 0.8), 0.14)],
        0: [((0.0, 0.2, 0.4), 0.5), ((0.0, 0.0, 0.3), 0.4)],
    },
}


@dataclass(frozen=True)
class Look:
    palette: dict
    soft: tuple
    glass: int | None
    soot_centre: dict
    scorch_fans: dict
    tint: tuple = (0.5, 0.78)
    under: tuple = ("211E1B", "5E382D")
    rust: str = "5B3A2E"
    frost: tuple = (0.55, 0.52, 0.46)
    chip: str = "948E84"
    dust: str = "A09685"
    dust_shield: float = 0.65
    ground_dust: float = 0.7
    team_scorch: float = 1.0
    team_grey: float = 0.6
    team_wreck: tuple = (0.28, 0.74)
    ao_strength: float = 0.45
    ceilings: tuple = ()


MERIDIAN = Look(PALETTE, (geo.RUBBER,), geo.GLASS, SOOT_CENTRE, SCORCH_FANS)


def any_region(g, region, ids):
    mask = g.is_region(region, ids[0])
    for k in ids[1:]:
        mask = g.math("MAXIMUM", mask, g.is_region(region, k))
    return mask


def limit_regions(g, col, region, ceilings):
    """Scale the colour of each listed region down until its luminance is at most the region's ceiling."""
    for key, ceiling in ceilings:
        lum = g.node("ShaderNodeRGBToBW")
        g.l.new(col, lum.inputs["Color"])
        scale = g.math("MINIMUM", g.math("DIVIDE", ceiling, g.math("MAXIMUM", lum.outputs["Val"], 1e-6)), 1.0)
        scaled = g.vmath("SCALE", col)
        g.l.new(scale, scaled.inputs["Scale"])
        col = g.mix(g.is_region(region, key), col, scaled.outputs[0])
    return col


def build_material(model_id, wear, shaded=False, seat=None, look=MERIDIAN):
    mat = bpy.data.materials.new("figure_hp_paint")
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
    up = g.vmath("DOT_PRODUCT", nrm, (0, 0, 1)).outputs["Value"]
    streak_vec = g.vmath("MULTIPLY", pos, (1.0, 1.0, 0.1)).outputs[0]

    n_coarse = g.noise(pos, 5.0, 3.0)
    n_mid = g.noise(pos, 24.0, 4.0)
    n_fine = g.noise(pos, 110.0, 2.0)
    n_streak = g.noise(streak_vec, 45.0, 3.0)
    pits = g.voronoi(pos, 170.0)

    edge_a = g.math("SUBTRACT", 1.0, g.vmath("DOT_PRODUCT", nrm, tnrm).outputs["Value"])
    bevel = g.node("ShaderNodeBevel", samples=8)
    bevel.inputs["Radius"].default_value = 0.005
    edge_b = g.math("SUBTRACT", 1.0, g.vmath("DOT_PRODUCT", bevel.outputs["Normal"], tnrm).outputs["Value"])
    edge = g.ramp(g.math("MAXIMUM", edge_a, edge_b), 0.012, 0.16)
    ao = g.node("ShaderNodeAmbientOcclusion", samples=12).outputs["AO"]
    g.n[-1].inputs["Distance"].default_value = 0.03

    is_team = g.is_region(region, geo.TEAM)
    is_glass = g.is_region(region, look.glass) if look.glass is not None else 0.0
    is_rubber = any_region(g, region, look.soft)
    plain = g.math("SUBTRACT", 1.0, is_glass, clamp=True)
    metalish = g.math("SUBTRACT", 1.0, is_rubber, clamp=True)

    base_col = g.node("ShaderNodeRGB")
    base_col.outputs[0].default_value = (0, 0, 0, 1)
    col = base_col.outputs[0]
    rough_v = g.node("ShaderNodeValue")
    rough_v.outputs[0].default_value = 0.6
    metal_v = g.node("ShaderNodeValue")
    metal_v.outputs[0].default_value = 0.0
    rough, metal = rough_v.outputs[0], metal_v.outputs[0]
    for key, (hexv, r, m) in look.palette.items():
        mask = g.is_region(region, key)
        c = lin(hexv) if hexv else (look.team_grey,) * 3
        col = g.mix(mask, col, (*c, 1.0))
        rough = g.mix(mask, rough, r, "FLOAT")
        metal = g.mix(mask, metal, m, "FLOAT")

    tint = g.math("MULTIPLY_ADD", n_mid, *look.tint)
    col = g.vmath("MULTIPLY", col, tint).outputs[0]

    frost = g.math("SUBTRACT", 1.0, g.ramp(pits, 0.04, 0.2))
    frost = g.math("MULTIPLY", frost, g.math("MULTIPLY", g.math("MULTIPLY", plain, metalish), 0.10 + 0.14 * wt))
    col = g.mix(frost, col, (*look.frost, 1.0))
    rough = g.mix(g.math("MULTIPLY", frost, 2.0, clamp=True), rough, 0.7, "FLOAT")

    score = g.math("ADD", g.math("MULTIPLY", n_mid, 0.55), g.math("MULTIPLY", edge, 0.55))
    score = g.math("ADD", score, g.math("MULTIPLY", n_fine, 0.2))
    spall = g.ramp(score, 0.98 - wt * 0.78, 1.02 - wt * 0.78 + 0.05)
    spall = g.math("MULTIPLY", spall, g.math("SUBTRACT", 1.0, g.math("MAXIMUM", is_rubber, is_glass)))
    under = g.mix(g.ramp(n_coarse, 0.45, 0.55), (*lin(look.under[0]), 1.0), (*lin(look.under[1]), 1.0))
    col = g.mix(spall, col, under)
    rough = g.mix(spall, rough, 0.72, "FLOAT")
    metal = g.mix(spall, metal, 0.0, "FLOAT")

    chip = g.math("MULTIPLY", g.ramp(edge, 0.25, 0.7), g.ramp(g.math("ADD", n_fine, g.math("MULTIPLY", n_mid, 0.5)), 0.45 - wt * 0.35, 0.8 - wt * 0.35))
    chip = g.math("MULTIPLY", chip, g.math("MULTIPLY", plain, metalish))
    col = g.mix(chip, col, (*lin(look.chip), 1.0))
    rough = g.mix(chip, rough, 0.34, "FLOAT")
    metal = g.mix(chip, metal, 1.0, "FLOAT")

    crev = g.math("MULTIPLY", g.math("SUBTRACT", 1.0, ao), 0.8)
    rust_m = g.math("MULTIPLY", g.ramp(n_streak, 0.52, 0.66), g.math("ADD", g.math("MULTIPLY", crev, 0.9), 0.15 + wt * 0.35))
    rust_m = g.math("MULTIPLY", rust_m, g.math("MULTIPLY", plain, g.math("SUBTRACT", 1.0, g.math("MULTIPLY", is_team, 0.7))))
    rust_m = g.math("MULTIPLY", g.math("MULTIPLY", rust_m, metalish), wt * 1.2, clamp=True)
    col = g.mix(rust_m, col, (*lin(look.rust), 1.0))
    rough = g.mix(rust_m, rough, 0.86, "FLOAT")
    metal = g.mix(rust_m, metal, 0.0, "FLOAT")

    soot_d = g.dist_to(pos, look.soot_centre[model_id])
    soot = g.math("MULTIPLY", g.math("SUBTRACT", 1.0, g.ramp(soot_d, 0.02, 0.24)), 0.8 + 0.2 * wt)
    soot = g.math("MULTIPLY", soot, g.math("MULTIPLY", plain, g.ramp(n_mid, 0.3, 0.6)))
    if wear and look.team_scorch < 1.0:
        soot = g.math("MULTIPLY", soot, g.math("SUBTRACT", 1.0, g.math("MULTIPLY", is_team, 1.0 - look.team_scorch)))
    col = g.mix(soot, col, (*lin("161412"), 1.0))
    rough = g.mix(soot, rough, 0.95, "FLOAT")

    scorch = 0.0
    for centre, radius in look.scorch_fans[model_id][wear]:
        d = g.dist_to(pos, centre)
        wob = g.math("MULTIPLY", g.math("SUBTRACT", n_mid, 0.5), 0.5)
        m = g.math("SUBTRACT", 1.0, g.ramp(g.math("ADD", d, wob), radius * 0.35, radius))
        scorch = m if scorch == 0.0 else g.math("MAXIMUM", scorch, m)
    if scorch != 0.0:
        scorch = g.math("MULTIPLY", scorch, plain)
        if wear and look.team_scorch < 1.0:
            scorch = g.math("MULTIPLY", scorch, g.math("SUBTRACT", 1.0, g.math("MULTIPLY", is_team, 1.0 - look.team_scorch)))
        col = g.mix(g.math("MULTIPLY", scorch, 0.92), col, (*lin("1C1A18"), 1.0))
        rough = g.mix(scorch, rough, 0.92, "FLOAT")
        metal = g.mix(scorch, metal, 0.0, "FLOAT")

    dust = g.math("MULTIPLY", g.ramp(up, 0.35, 0.9), g.math("ADD", g.math("MULTIPLY", n_mid, 0.8), 0.25))
    dust = g.math("ADD", dust, g.math("MULTIPLY", crev, 0.45))
    ground = g.math("SUBTRACT", 1.0, g.ramp(z, 0.02, 0.16))
    dust = g.math("ADD", dust, g.math("MULTIPLY", ground, look.ground_dust if wear else 0.2))
    dust = g.math("MULTIPLY", dust, g.math("MULTIPLY", plain, 0.35 + 0.4 * wt), clamp=True)
    dust = g.math("MULTIPLY", dust, g.math("SUBTRACT", 1.0, g.math("MAXIMUM", g.math("MULTIPLY", is_team, 0.55), g.math("MULTIPLY", is_rubber, look.dust_shield))))
    col = g.mix(dust, col, (*lin(look.dust), 1.0))
    rough = g.mix(dust, rough, 0.93, "FLOAT")
    metal = g.mix(dust, metal, 0.0, "FLOAT")

    col = limit_regions(g, col, region, look.ceilings)
    lum = g.node("ShaderNodeRGBToBW")
    g.l.new(col, lum.inputs["Color"])
    floor, cap = (0.40, 0.74) if wear else look.team_wreck
    grey = g.math("MAXIMUM", g.math("MINIMUM", lum.outputs["Val"], cap), floor)
    grey_col = g.node("ShaderNodeCombineColor")
    for name in ("Red", "Green", "Blue"):
        g.l.new(grey, grey_col.inputs[name])
    col = g.mix(is_team, col, grey_col.outputs["Color"])

    if shaded:
        if seat:
            bw = g.node("ShaderNodeRGBToBW")
            g.l.new(col, bw.inputs["Color"])
            scale = g.math("DIVIDE", bw.outputs["Val"], 0.6)
            tinted = g.vmath("MULTIPLY", (*lin(seat),), scale).outputs[0]
            col = g.mix(is_team, col, tinted)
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
