"""Weathered rock shader for the boulder high poly (bake source only).

Palette from chapter 01 1c.3: scree base, shade and highlight, the fresh fracture face and the fracture shadow. Layers
(2.3): base colour with a coarse tint, sun-bleached top, frost on windward (west) faces, sand against the west base,
tafoni pits and stress cracks from the `pit` and `crack` point attributes, the fresh fracture face by region.
`bake_rough` and `bake_metal` Value nodes pick what the emission outputs, as in the other model shaders.
"""

import bpy

from boulder_stack import FRESH
from harvester_paint import Graph, lin

BASE, SHADE, HIGHLIGHT = "6E6458", "554C42", "867A6C"
FRESH_DARK, FRESH_LIGHT, FRACTURE_SHADOW = "7C7366", "8A8072", "3A342E"
BLEACHED_CAP = FRESH_LIGHT
FROST, SAND = "D8D2C4", "CFAF76"
ROUGHNESS = 0.88
FRESH_ROUGHNESS = 0.78
CRACK_ROUGHNESS = 0.95
FACET_TONE, FRESH_SHARE = 0.3, 0.7


def colour(hexstring):
    return (*lin(hexstring), 1.0)


def attribute(g, name):
    return g.node("ShaderNodeAttribute", attribute_name=name, attribute_type="GEOMETRY").outputs["Fac"]


def weathered_rock(g, pos, normal, height):
    tint = g.ramp(g.noise(pos, 6.0, 3.0), 0.3, 0.7)
    col = g.mix(tint, colour(BASE), colour(HIGHLIGHT))
    grain = g.math("MULTIPLY_ADD", g.noise(pos, 24.0, 4.0), 0.4, 0.8)
    col = g.vmath("MULTIPLY", col, grain).outputs[0]
    up = g.ramp(g.vmath("DOT_PRODUCT", normal, (0, 0, 1)).outputs["Value"], 0.4, 1.0)
    bleach = g.math("MULTIPLY", g.ramp(height, 0.5, 1.05), g.math("MULTIPLY_ADD", up, 0.5, 0.35))
    return g.mix(g.math("MULTIPLY", bleach, 0.6), col, colour(BLEACHED_CAP))


def fracture_facets(g, col, facet):
    """Each planar face has its own tone; the fracture planes (facet 1) are fresh rock."""
    col = g.vmath("MULTIPLY", col, g.math("MULTIPLY_ADD", facet, FACET_TONE, 1.0)).outputs[0]
    fresh = g.ramp(facet, 0.7, 1.0)
    return g.mix(g.math("MULTIPLY", fresh, FRESH_SHARE), col, colour(FRESH_LIGHT))


def west_exposure(g, normal):
    return g.ramp(g.math("MULTIPLY", g.vmath("DOT_PRODUCT", normal, (1, 0, 0)).outputs["Value"], -1.0), 0.3, 0.9)


def frost_and_sand(g, col, pos, normal, height):
    west = west_exposure(g, normal)
    frost = g.math("MULTIPLY", west, g.math("MULTIPLY_ADD", g.noise(pos, 18.0, 3.0), 0.5, 0.3))
    col = g.mix(g.math("MULTIPLY", frost, 0.22), col, colour(FROST))
    low = g.math("SUBTRACT", 1.0, g.ramp(height, 0.03, 0.17))
    drift = g.math("MULTIPLY", low, g.ramp(g.math("MULTIPLY", west, 1.0), 0.05, 0.6))
    return g.mix(g.math("MULTIPLY", drift, 0.6), col, colour(SAND))


def marks(g, col, crack, pit):
    col = g.mix(g.math("MULTIPLY", g.ramp(pit, 0.05, 0.9), 0.7), col, colour(SHADE))
    return g.mix(g.ramp(crack, 0.12, 0.6), col, colour(FRACTURE_SHADOW))


def build_material(shaded=False):
    mat = bpy.data.materials.new("boulder_hp_paint")
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    g = Graph(tree)
    geom = g.node("ShaderNodeNewGeometry")
    pos, normal = geom.outputs["Position"], geom.outputs["Normal"]
    xyz = g.node("ShaderNodeSeparateXYZ")
    g.l.new(pos, xyz.inputs[0])
    height = xyz.outputs["Z"]
    region = attribute(g, "region")
    crack, pit, facet = attribute(g, "crack"), attribute(g, "pit"), attribute(g, "facet")
    col = fracture_facets(g, weathered_rock(g, pos, normal, height), facet)
    col = frost_and_sand(g, col, pos, normal, height)
    col = marks(g, col, crack, pit)
    is_fresh = g.is_region(region, FRESH)
    fresh = g.mix(g.ramp(g.noise(pos, 22.0, 2.0), 0.3, 0.7), colour(FRESH_DARK), colour(FRESH_LIGHT))
    col = g.mix(is_fresh, col, fresh)
    rough = g.mix(is_fresh, ROUGHNESS, FRESH_ROUGHNESS, "FLOAT")
    rough = g.mix(g.ramp(crack, 0.12, 0.6), rough, CRACK_ROUGHNESS, "FLOAT")
    return finish_material(g, mat, col, rough, shaded)


def finish_material(g, mat, col, rough, shaded):
    result = g.node("ShaderNodeOutputMaterial")
    if shaded:
        bsdf = g.node("ShaderNodeBsdfPrincipled")
        g.l.new(col, bsdf.inputs["Base Color"])
        g.l.new(rough, bsdf.inputs["Roughness"])
        g.l.new(bsdf.outputs["BSDF"], result.inputs["Surface"])
        return mat
    mode_r = g.node("ShaderNodeValue")
    mode_r.name = "bake_rough"
    grey = g.node("ShaderNodeCombineColor")
    for name in ("Red", "Green", "Blue"):
        g.l.new(rough, grey.inputs[name])
    out = g.mix(mode_r.outputs[0], col, grey.outputs["Color"])
    emit = g.node("ShaderNodeEmission")
    g.l.new(out, emit.inputs["Color"])
    g.l.new(emit.outputs["Emission"], result.inputs["Surface"])
    return mat
