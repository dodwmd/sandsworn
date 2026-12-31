"""Procedural painted-and-weathered shader for the medium tank high poly (bake source only).

Reads the per-face `region` attribute (palette id from medium_tank_geo) and layers: enamel spall, edge
chipping, rust streaks, soot, scorch fans, settled dust, storm frosting. `bake_mode` Value nodes pick
what the emission outputs: 0 base colour, 1 roughness, 2 metallic. TEAM faces end as luminance-only grey.
"""

import bpy

import medium_tank_geo as geo

PALETTE = {
    geo.IRON: ("3B3A38", 0.60, 0.35),
    geo.SLAB: ("8A857B", 0.90, 0.0),
    geo.OXIDE: ("6A4034", 0.80, 0.0),
    geo.SLAG: ("4A5648", 0.55, 0.0),
    geo.LIME: ("CBC4B0", 0.85, 0.0),
    geo.CHALK: ("F2F0E8", 0.85, 0.0),
    geo.SCORCH: ("272624", 0.90, 0.0),
    geo.TEAM: (None, 0.55, 0.0),
    geo.RUBBER: ("242322", 0.92, 0.0),
    geo.STEEL: ("8C8A86", 0.40, 0.85),
    geo.ORE: ("CFC8B2", 0.30, 0.25),
    geo.GLASS: ("0C0B0A", 0.42, 0.0),
}
WEAR_STRENGTH = {100: 0.42, 60: 0.62, 25: 0.80, 0: 0.94}
SCORCH_FANS = {
    100: [],
    60: [((-0.30, 0.45, 0.30), 0.24), ((0.20, -0.62, 0.34), 0.24), ((0.0, 0.95, 0.52), 0.22)],
    25: [((-0.45, 0.10, 0.25), 0.34), ((0.20, -0.62, 0.34), 0.30), ((0.15, 0.20, 0.55), 0.26), ((0.0, 0.95, 0.5), 0.24), ((-0.2, -0.3, 0.5), 0.26)],
    0: [((-0.3, 0.0, 0.4), 0.7), ((0.3, 0.0, 0.4), 0.65), ((0.0, -0.5, 0.45), 0.6), ((0.0, 0.5, 0.45), 0.55), ((0.1, 0.0, 0.7), 0.5)],
}
SOOT_AT = [(0.0, 1.13, 0.52), (-0.21, -0.63, 0.30), (0.21, -0.63, 0.30)]


def lin(hexstr):
    c = [int(hexstr[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


class Graph:
    def __init__(self, tree):
        self.t = tree
        self.n = tree.nodes
        self.l = tree.links

    def node(self, kind, **props):
        node = self.n.new(kind)
        for key, value in props.items():
            setattr(node, key, value)
        return node

    def put(self, socket, value):
        if value is None:
            return
        if isinstance(value, (int, float, tuple, list)):
            socket.default_value = value
        else:
            self.l.new(value, socket)

    def math(self, op, a=None, b=None, c=None, clamp=False):
        node = self.node("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            self.put(node.inputs[i], v)
        return node.outputs[0]

    def vmath(self, op, a=None, b=None):
        node = self.node("ShaderNodeVectorMath", operation=op)
        for i, v in enumerate((a, b)):
            if v is not None:
                self.put(node.inputs[i], v)
        return node

    def ramp(self, value, lo, hi):
        node = self.node("ShaderNodeMapRange", clamp=True)
        self.put(node.inputs["Value"], value)
        node.inputs["From Min"].default_value = lo
        node.inputs["From Max"].default_value = hi
        return node.outputs["Result"]

    def mix(self, factor, a, b, kind="RGBA"):
        node = self.node("ShaderNodeMix", data_type=kind)
        ia, ib, out = (2, 3, 0) if kind == "FLOAT" else (6, 7, 2)
        self.put(node.inputs[0], factor)
        self.put(node.inputs[ia], a)
        self.put(node.inputs[ib], b)
        return node.outputs[out]

    def noise(self, vec, scale, detail=3.0, rough=0.55):
        node = self.node("ShaderNodeTexNoise")
        node.inputs["Scale"].default_value = scale
        node.inputs["Detail"].default_value = detail
        node.inputs["Roughness"].default_value = rough
        self.l.new(vec, node.inputs["Vector"])
        return node.outputs["Fac"]

    def voronoi(self, vec, scale, feature="F1"):
        node = self.node("ShaderNodeTexVoronoi", feature=feature)
        node.inputs["Scale"].default_value = scale
        self.l.new(vec, node.inputs["Vector"])
        return node.outputs["Distance"]

    def is_region(self, region, k):
        return self.math("COMPARE", region, float(k), 0.3)

    def dist_to(self, pos, centre):
        diff = self.vmath("SUBTRACT", pos, tuple(centre))
        node = self.node("ShaderNodeVectorMath", operation="LENGTH")
        self.l.new(diff.outputs[0], node.inputs[0])
        return node.outputs["Value"]


def build_material(wear, shaded=False, seat=None):
    mat = bpy.data.materials.new("medium_tank_hp_paint")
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
    up = g.math("MULTIPLY", g.vmath("DOT_PRODUCT", nrm, (0, 0, 1)).outputs["Value"], 1.0)
    streak_vec = g.vmath("MULTIPLY", pos, (1.0, 1.0, 0.1)).outputs[0]

    n_coarse = g.noise(pos, 5.0, 3.0)
    n_mid = g.noise(pos, 24.0, 4.0)
    n_fine = g.noise(pos, 110.0, 2.0)
    n_streak = g.noise(streak_vec, 45.0, 3.0)
    pits = g.voronoi(pos, 170.0)
    cells = g.voronoi(pos, 40.0)

    edge_a = g.math("SUBTRACT", 1.0, g.vmath("DOT_PRODUCT", nrm, tnrm).outputs["Value"])
    bevel = g.node("ShaderNodeBevel", samples=8)
    bevel.inputs["Radius"].default_value = 0.010
    edge_b = g.math("SUBTRACT", 1.0, g.vmath("DOT_PRODUCT", bevel.outputs["Normal"], tnrm).outputs["Value"])
    edge = g.ramp(g.math("MAXIMUM", edge_a, edge_b), 0.012, 0.16)
    ao = g.node("ShaderNodeAmbientOcclusion", samples=12).outputs["AO"]
    g.n[-1].inputs["Distance"].default_value = 0.06

    is_ore, is_team, is_glass = (g.is_region(region, k) for k in (geo.ORE, geo.TEAM, geo.GLASS))
    is_rubber, is_steel = g.is_region(region, geo.RUBBER), g.is_region(region, geo.STEEL)
    plain = g.math("SUBTRACT", 1.0, g.math("MAXIMUM", is_ore, is_glass), clamp=True)
    metalish = g.math("SUBTRACT", 1.0, is_rubber, clamp=True)

    col, rough, metal = (0.0, 0.0, 0.0, 1.0), 0.6, 0.0
    base_col = g.node("ShaderNodeRGB")
    base_col.outputs[0].default_value = (0, 0, 0, 1)
    col = base_col.outputs[0]
    rough_v = g.node("ShaderNodeValue")
    rough_v.outputs[0].default_value = 0.6
    metal_v = g.node("ShaderNodeValue")
    metal_v.outputs[0].default_value = 0.0
    rough, metal = rough_v.outputs[0], metal_v.outputs[0]
    for key, (hexv, r, m) in PALETTE.items():
        mask = g.is_region(region, key)
        c = lin(hexv) if hexv else (0.6, 0.6, 0.6)
        col = g.mix(mask, col, (*c, 1.0))
        rough = g.mix(mask, rough, r, "FLOAT")
        metal = g.mix(mask, metal, m, "FLOAT")

    tint = g.math("MULTIPLY_ADD", n_mid, 0.5, 0.78)
    col = g.vmath("MULTIPLY", col, tint).outputs[0]

    frost = g.math("SUBTRACT", 1.0, g.ramp(pits, 0.04, 0.2))
    frost = g.math("MULTIPLY", frost, g.math("MULTIPLY", g.math("MULTIPLY", plain, metalish), 0.10 + 0.14 * wt))
    col = g.mix(frost, col, (0.55, 0.53, 0.48, 1.0))
    rough = g.mix(g.math("MULTIPLY", frost, 2.0, clamp=True), rough, 0.7, "FLOAT")

    score = g.math("ADD", g.math("MULTIPLY", n_mid, 0.55), g.math("MULTIPLY", edge, 0.55))
    score = g.math("ADD", score, g.math("MULTIPLY", n_fine, 0.2))
    spall = g.ramp(score, 0.98 - wt * 0.78, 1.02 - wt * 0.78 + 0.05)
    spall = g.math("MULTIPLY", spall, g.math("SUBTRACT", 1.0, g.math("MAXIMUM", is_rubber, g.math("MAXIMUM", is_ore, is_glass))))
    under = g.mix(g.ramp(n_coarse, 0.45, 0.55), (*lin("201F1D"), 1.0), (*lin("5E382D"), 1.0))
    col = g.mix(spall, col, under)
    rough = g.mix(spall, rough, 0.72, "FLOAT")
    metal = g.mix(spall, metal, 0.0, "FLOAT")

    chip = g.math("MULTIPLY", g.ramp(edge, 0.25, 0.7), g.ramp(g.math("ADD", n_fine, g.math("MULTIPLY", n_mid, 0.5)), 0.45 - wt * 0.35, 0.8 - wt * 0.35))
    chip = g.math("MULTIPLY", chip, g.math("MULTIPLY", plain, metalish))
    col = g.mix(chip, col, (*lin("908E89"), 1.0))
    rough = g.mix(chip, rough, 0.34, "FLOAT")
    metal = g.mix(chip, metal, 1.0, "FLOAT")

    crev = g.math("MULTIPLY", g.math("SUBTRACT", 1.0, ao), 0.8)
    rust_m = g.math("MULTIPLY", g.ramp(n_streak, 0.52, 0.66), g.math("ADD", g.math("MULTIPLY", crev, 0.9), 0.15 + wt * 0.35))
    rust_m = g.math("MULTIPLY", rust_m, g.math("MULTIPLY", plain, g.math("SUBTRACT", 1.0, g.math("MULTIPLY", is_team, 0.7))))
    rust_m = g.math("MULTIPLY", g.math("MULTIPLY", rust_m, metalish), wt * 1.2, clamp=True)
    col = g.mix(rust_m, col, (*lin("5B3A2E"), 1.0))
    rough = g.mix(rust_m, rough, 0.86, "FLOAT")
    metal = g.mix(rust_m, metal, 0.0, "FLOAT")

    soot = 0.0
    for centre in SOOT_AT:
        d = g.dist_to(pos, centre)
        m = g.math("SUBTRACT", 1.0, g.ramp(d, 0.02, 0.26))
        soot = m if soot == 0.0 else g.math("MAXIMUM", soot, m)
    soot = g.math("MULTIPLY", soot, 0.8 + 0.2 * wt)
    soot = g.math("MULTIPLY", soot, g.math("MULTIPLY", plain, g.ramp(n_mid, 0.3, 0.6)))
    col = g.mix(soot, col, (*lin("161514"), 1.0))
    rough = g.mix(soot, rough, 0.95, "FLOAT")

    scorch = 0.0
    for centre, radius in SCORCH_FANS[wear]:
        d = g.dist_to(pos, centre)
        wob = g.math("MULTIPLY", g.math("SUBTRACT", n_mid, 0.5), 0.5)
        m = g.math("SUBTRACT", 1.0, g.ramp(g.math("ADD", d, wob), radius * 0.35, radius))
        scorch = m if scorch == 0.0 else g.math("MAXIMUM", scorch, m)
    if scorch != 0.0:
        scorch = g.math("MULTIPLY", scorch, plain)
        col = g.mix(g.math("MULTIPLY", scorch, 0.92), col, (*lin("1C1B19"), 1.0))
        rough = g.mix(scorch, rough, 0.92, "FLOAT")
        metal = g.mix(scorch, metal, 0.0, "FLOAT")

    dust = g.math("MULTIPLY", g.ramp(up, 0.35, 0.9), g.math("ADD", g.math("MULTIPLY", n_mid, 0.8), 0.25))
    dust = g.math("ADD", dust, g.math("MULTIPLY", crev, 0.45))
    ground = g.math("SUBTRACT", 1.0, g.ramp(z, 0.02, 0.32))
    dust = g.math("ADD", dust, g.math("MULTIPLY", ground, 0.7))
    dust = g.math("MULTIPLY", dust, g.math("MULTIPLY", plain, 0.35 + 0.4 * wt), clamp=True)
    dust = g.math("MULTIPLY", dust, g.math("SUBTRACT", 1.0, g.math("MAXIMUM", g.math("MULTIPLY", is_team, 0.55), g.math("MULTIPLY", is_rubber, 0.65))))
    col = g.mix(dust, col, (*lin("A09685"), 1.0))
    rough = g.mix(dust, rough, 0.93, "FLOAT")
    metal = g.mix(dust, metal, 0.0, "FLOAT")

    ore_tint = g.mix(g.ramp(n_mid, 0.35, 0.65), (*lin("BDB6A0"), 1.0), (*lin("E6E0CC"), 1.0))
    shard = g.math("SUBTRACT", 1.0, g.ramp(g.voronoi(pos, 70.0), 0.06, 0.2))
    ore_tint = g.mix(g.math("MULTIPLY", shard, 0.22), ore_tint, (*lin("C9E6E6"), 1.0))
    col = g.mix(is_ore, col, ore_tint)

    lum = g.node("ShaderNodeRGBToBW")
    g.l.new(col, lum.inputs["Color"])
    grey = g.math("MAXIMUM", g.math("MINIMUM", lum.outputs["Val"], 0.74), 0.40 if wear else 0.28)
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
    mode_k = g.node("ShaderNodeValue")
    mode_k.name = "bake_mask"
    rgb_k = g.node("ShaderNodeCombineColor")
    for name in ("Red", "Green", "Blue"):
        g.l.new(is_ore, rgb_k.inputs[name])
    out = g.mix(mode_k.outputs[0], out, rgb_k.outputs["Color"])
    emit = g.node("ShaderNodeEmission")
    g.l.new(out, emit.inputs["Color"])
    result = g.node("ShaderNodeOutputMaterial")
    g.l.new(emit.outputs["Emission"], result.inputs["Surface"])
    return mat
