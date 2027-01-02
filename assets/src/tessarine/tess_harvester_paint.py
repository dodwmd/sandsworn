"""Procedural weathered-cloth shader for the Tessarine harvester high poly (bake source only).

Reads the per-face `region` attribute (tess_palette) and layers: canvas weave and tonal patches, rust on iron, scorch fans,
drifted sand, salt bloom at the seams. `bake_rough` and `bake_metal` Value nodes pick what the emission outputs (structure_bake).
TEAM faces end as luminance-only grey, mean 0.6, range 0.45-0.75; at the wreck they are scorched to the dark band of
tess_palette.WRECK_TEAM_GREY. The canvas texture is mild and lifted by `CANVAS_BAKE_LIFT` so that, after the bake multiplies the
base colour by its ambient occlusion (structure_bake.pack), the baked canvas mean stays within CIEDE2000 3 of the palette value
(chapter 11 section 3; tess_harvester_check measures it on the exported GLB).
"""

import bpy

import tess_palette as pal
from harvester_paint import Graph, lin

DUST = "98A89C"
WEAR_STRENGTH = {100: 0.30, 60: 0.55, 25: 0.78, 0: 0.95}
TEAM_LUMINANCE = {wear: (0.45, 0.75) for wear in (100, 60, 25)}
TEAM_LUMINANCE[0] = pal.WRECK_TEAM_GREY
TEAM_BASE_GREY = 0.64
CLOTH = (pal.CANVAS, pal.SAGE, pal.HIDDEN)
SCORCH_FANS = {
    100: [],
    60: [((0.135, 0.33, 0.55), 0.24), ((0.0, 0.55, 0.40), 0.20)],
    25: [((0.135, 0.33, 0.55), 0.32), ((0.0, 0.58, 0.40), 0.30), ((0.0, -0.40, 0.50), 0.26), ((-0.3, 0.2, 0.40), 0.20)],
    0: [((0.135, 0.33, 0.55), 0.55), ((0.0, 0.55, 0.40), 0.50), ((0.0, -0.40, 0.50), 0.55), ((0.0, 0.2, 0.50), 0.55), ((0.0, -0.7, 0.7), 0.40)],
}
BURN = {100: 0.0, 60: 0.0, 25: 0.05, 0: 0.12}


class Layers:
    """The running colour, roughness and metallic sockets of one material, with the shared noise inputs."""

    def __init__(self, g, wear):
        self.g = g
        self.wear = wear
        self.strength = WEAR_STRENGTH[wear]
        geom = g.node("ShaderNodeNewGeometry")
        self.pos, self.nrm = geom.outputs["Position"], geom.outputs["Normal"]
        self.region = g.node("ShaderNodeAttribute", attribute_name="region", attribute_type="GEOMETRY").outputs["Fac"]
        xyz = g.node("ShaderNodeSeparateXYZ")
        g.l.new(self.pos, xyz.inputs[0])
        self.z = xyz.outputs["Z"]
        self.up = g.vmath("DOT_PRODUCT", self.nrm, (0, 0, 1)).outputs["Value"]
        self.coarse = g.noise(self.pos, 4.0, 3.0)
        self.mid = g.noise(self.pos, 22.0, 4.0)
        self.fine = g.noise(self.pos, 120.0, 2.0)
        streak_vec = g.vmath("MULTIPLY", self.pos, (1.0, 1.0, 0.12)).outputs[0]
        self.streak = g.noise(streak_vec, 40.0, 3.0)
        self.is_team = g.math("MAXIMUM", g.is_region(self.region, pal.TEAM), g.is_region(self.region, pal.HIDDEN_TEAM))
        self.is_cloth = self.any_region(CLOTH)
        self.is_canvas = self.any_region((pal.CANVAS, pal.HIDDEN))
        self.is_iron = self.any_region((pal.SPAR, pal.STEEL))
        self.colour, self.rough, self.metal = self.base_layers()

    def any_region(self, ids):
        out = self.g.is_region(self.region, ids[0])
        for k in ids[1:]:
            out = self.g.math("MAXIMUM", out, self.g.is_region(self.region, k))
        return out

    def base_layers(self):
        g = self.g
        node = g.node("ShaderNodeRGB")
        node.outputs[0].default_value = (0, 0, 0, 1)
        col = node.outputs[0]
        rough, metal = 0.6, 0.0
        for key, hexv in pal.HEX.items():
            mask = g.is_region(self.region, key)
            col = g.mix(mask, col, (*lin(hexv), 1.0))
            rough = g.mix(mask, rough, pal.ROUGHNESS[key], "FLOAT")
            metal = g.mix(mask, metal, pal.METAL.get(key, 0.0), "FLOAT")
        for key in (pal.TEAM, pal.HIDDEN_TEAM):
            mask = g.is_region(self.region, key)
            col = g.mix(mask, col, (TEAM_BASE_GREY,) * 3 + (1.0,))
            rough = g.mix(mask, rough, pal.ROUGHNESS[key], "FLOAT")
        return col, rough, metal

    def blend(self, mask, colour, rough=None, metal=None):
        g = self.g
        self.colour = g.mix(mask, self.colour, colour)
        if rough is not None:
            self.rough = g.mix(mask, self.rough, rough, "FLOAT")
        if metal is not None:
            self.metal = g.mix(mask, self.metal, metal, "FLOAT")

    def tonal_patches(self):
        g = self.g
        tint = g.math("MULTIPLY_ADD", self.mid, 0.16, 0.92)
        lift = g.math("MULTIPLY_ADD", self.is_canvas, pal.CANVAS_BAKE_LIFT - 1.0, 1.0)
        self.colour = g.vmath("MULTIPLY", self.colour, g.math("MULTIPLY", tint, lift)).outputs[0]

    def weave(self):
        g = self.g
        warp = g.node("ShaderNodeTexWave", wave_type="BANDS", bands_direction="X")
        weft = g.node("ShaderNodeTexWave", wave_type="BANDS", bands_direction="Y")
        for node in (warp, weft):
            node.inputs["Scale"].default_value = 90.0
            node.inputs["Distortion"].default_value = 1.5
            g.l.new(self.pos, node.inputs["Vector"])
        cross = g.math("MULTIPLY", g.math("ADD", warp.outputs["Fac"], weft.outputs["Fac"]), 0.5)
        shade = g.math("MULTIPLY_ADD", cross, 0.08, 0.96)
        factor = g.math("MULTIPLY", self.is_cloth, 1.0)
        woven = g.vmath("MULTIPLY", self.colour, g.math("MULTIPLY_ADD", factor, g.math("SUBTRACT", shade, 1.0), 1.0)).outputs[0]
        self.colour = woven

    def rust_and_soot(self):
        g = self.g
        streak = g.ramp(self.streak, 0.50, 0.64)
        amount = g.math("MULTIPLY", g.math("MULTIPLY", streak, self.is_iron), self.strength * 1.3, clamp=True)
        self.blend(amount, (*lin(pal.HEX[pal.RUST]), 1.0), 0.86, 0.0)
        salt = g.math("MULTIPLY", g.ramp(self.fine, 0.6, 0.75), g.math("MULTIPLY", self.is_cloth, 0.05 + 0.08 * self.strength))
        self.blend(g.math("MULTIPLY", salt, g.math("SUBTRACT", 1.0, self.is_team)), (*lin(pal.HEX[pal.SALT]), 1.0))

    def fans(self):
        return SCORCH_FANS[self.wear]

    def iron_dust(self):
        return pal.IRON_DUST

    def scorch(self):
        g = self.g
        total = 0.0
        for centre, radius in self.fans():
            d = g.dist_to(self.pos, centre)
            wobble = g.math("MULTIPLY", g.math("SUBTRACT", self.mid, 0.5), 0.5)
            fan = g.math("SUBTRACT", 1.0, g.ramp(g.math("ADD", d, wobble), radius * 0.35, radius))
            total = fan if total == 0.0 else g.math("MAXIMUM", total, fan)
        if total == 0.0:
            return total
        plain = g.math("SUBTRACT", 1.0, self.is_team)
        self.blend(g.math("MULTIPLY", g.math("MULTIPLY", total, plain), 0.92), (*lin(pal.HEX[pal.SCORCH]), 1.0), 0.92, 0.0)
        return total

    def dust(self, scorch):
        g = self.g
        facing = g.ramp(self.up, 0.30, 0.9)
        drift = g.math("MULTIPLY", facing, g.math("MULTIPLY_ADD", self.mid, 0.8, 0.25))
        ground = g.math("SUBTRACT", 1.0, g.ramp(self.z, 0.02, 0.30))
        amount = g.math("MULTIPLY", g.math("ADD", drift, g.math("MULTIPLY", ground, 0.7)), 0.25 + 0.30 * self.strength, clamp=True)
        amount = g.math("MULTIPLY", amount, g.math("SUBTRACT", 1.0, g.math("MULTIPLY", self.is_team, 0.55)))
        if scorch != 0.0:
            amount = g.math("MULTIPLY", amount, g.math("SUBTRACT", 1.0, g.math("MULTIPLY", scorch, 0.75)))
        cloth_dust = g.math("MULTIPLY", amount, g.math("MULTIPLY_ADD", self.is_cloth, 1.0 - self.iron_dust(), self.iron_dust()))
        self.blend(cloth_dust, (*lin(DUST), 1.0), 0.93, 0.0)

    def team_grey(self):
        g = self.g
        if BURN[self.wear]:
            self.colour = g.vmath("MULTIPLY", self.colour, (1.0 - BURN[self.wear],) * 3).outputs[0]
        lum = g.node("ShaderNodeRGBToBW")
        g.l.new(self.colour, lum.inputs["Color"])
        low, high = TEAM_LUMINANCE[self.wear]
        grey = g.math("MAXIMUM", g.math("MINIMUM", lum.outputs["Val"], high), low)
        combine = g.node("ShaderNodeCombineColor")
        for name in ("Red", "Green", "Blue"):
            g.l.new(grey, combine.inputs[name])
        self.colour = g.mix(self.is_team, self.colour, combine.outputs["Color"])


def finish_shaded(g, layers, seat):
    col = layers.colour
    if seat:
        bw = g.node("ShaderNodeRGBToBW")
        g.l.new(col, bw.inputs["Color"])
        tinted = g.vmath("MULTIPLY", (*lin(seat),), g.math("DIVIDE", bw.outputs["Val"], pal.TEAM_GREY)).outputs[0]
        col = g.mix(layers.is_team, col, tinted)
    bsdf = g.node("ShaderNodeBsdfPrincipled")
    g.l.new(col, bsdf.inputs["Base Color"])
    g.l.new(layers.rough, bsdf.inputs["Roughness"])
    g.l.new(layers.metal, bsdf.inputs["Metallic"])
    result = g.node("ShaderNodeOutputMaterial")
    g.l.new(bsdf.outputs["BSDF"], result.inputs["Surface"])


def finish_baked(g, layers):
    mode_r, mode_m = g.node("ShaderNodeValue"), g.node("ShaderNodeValue")
    mode_r.name, mode_m.name = "bake_rough", "bake_metal"
    greys = []
    for value in (layers.rough, layers.metal):
        node = g.node("ShaderNodeCombineColor")
        for name in ("Red", "Green", "Blue"):
            g.l.new(value, node.inputs[name])
        greys.append(node.outputs["Color"])
    out = g.mix(mode_r.outputs[0], layers.colour, greys[0])
    out = g.mix(mode_m.outputs[0], out, greys[1])
    emit = g.node("ShaderNodeEmission")
    g.l.new(out, emit.inputs["Color"])
    result = g.node("ShaderNodeOutputMaterial")
    g.l.new(emit.outputs["Emission"], result.inputs["Surface"])


def build_material(wear, shaded=False, seat=None):
    mat = bpy.data.materials.new("harvester_tess_paint")
    mat.use_nodes = True
    mat.node_tree.nodes.clear()
    g = Graph(mat.node_tree)
    layers = Layers(g, wear)
    layers.tonal_patches()
    layers.weave()
    layers.rust_and_soot()
    layers.dust(layers.scorch())
    layers.team_grey()
    if shaded:
        finish_shaded(g, layers, seat)
    else:
        finish_baked(g, layers)
    return mat
