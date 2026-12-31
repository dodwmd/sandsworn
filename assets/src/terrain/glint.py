"""Glint field graphs: salt-pan crust fields, crystal rosette fields and macro noise (art bible 1.4, 5.4).

Each builder returns three scalar sockets (or floats) that glint_fields packs into the red, green and blue of one float render.
Distances are in Voronoi units: one unit is one cell, 1 / freq of a repeat.
"""

BLADE_WIDTH = 0.12
ROSETTE_RADIUS = 0.7
ROSETTE_SHARE = 0.8
HAIR_FREQ = 12
FINE_HAIR_FREQ = 21
ROSETTE_FREQ = 12
SHARD_FREQ = 34
SHARD_HEIGHT = 0.4
NORMAL_ROSETTE_FREQ = 5
BLADE_AXES = ((0, 1, 2), (1, 2, 0), (2, 0, 1), (1, 0, 2), (0, 2, 1), (2, 1, 0))


def channels(g, color):
    node = g.node("ShaderNodeSeparateColor")
    g.tree.links.new(color, node.inputs["Color"])
    return node.outputs["Red"], node.outputs["Green"], node.outputs["Blue"]


def vector_op(g, operation, first, second=None):
    node = g.node("ShaderNodeVectorMath", operation=operation)
    g.tree.links.new(first, node.inputs[0])
    if isinstance(second, tuple):
        node.inputs[1].default_value = second
    elif second is not None:
        g.tree.links.new(second, node.inputs[1])
    return node.outputs["Value"] if operation == "DOT_PRODUCT" else node.outputs["Vector"]


def offset_from_cell(g, cell):
    point = cell.inputs["Vector"].links[0].from_socket
    return vector_op(g, "SUBTRACT", point, cell.outputs["Position"])


def blade_direction(g, rgb, order):
    combined = g.node("ShaderNodeCombineXYZ")
    for index, source in enumerate(order):
        g.tree.links.new(rgb[source], combined.inputs[index])
    return vector_op(g, "NORMALIZE", vector_op(g, "SUBTRACT", combined.outputs[0], (0.5, 0.5, 0.5)))


def blades(g, cell, rgb):
    """Thin plates through the cell centre in three random directions: the intersecting blades of a desert rose."""
    offset = offset_from_cell(g, cell)
    plates = []
    for order in BLADE_AXES:
        across = g.math("ABSOLUTE", vector_op(g, "DOT_PRODUCT", offset, blade_direction(g, rgb, order)))
        plates.append(g.sub(1.0, g.clamp01(g.mul(across, 1.0 / BLADE_WIDTH))))
    return g.math("MAXIMUM", g.math("MAXIMUM", plates[0], plates[1]), plates[2])


def rosette(g, freq, seed):
    """Return (height, cluster random): blades fall off with distance from the cell centre; only a share of cells hold a cluster."""
    cell = g.voronoi(freq, freq, seed, "F1", 1.0)
    red, green, blue = channels(g, cell.outputs["Color"])
    present = g.smoothstep(1.0 - ROSETTE_SHARE - 0.03, 1.0 - ROSETTE_SHARE, g.hash_of(g.mul(red, 131.0)))
    radial = g.sub(1.0, g.smoothstep(0.08, ROSETTE_RADIUS, cell.outputs["Distance"]))
    shape = g.add(0.05, g.mul(blades(g, cell, (red, green, blue)), 0.95))
    tall = g.lerp(0.65, 1.0, blue)
    return g.mul(g.mul(present, radial), g.mul(shape, tall)), g.mul(green, present)


def hairline_fields(g):
    """R and G hairline edge distances at two scales (the plate cracks themselves are salt_pan.py), B unused."""
    _, coarse = g.cell_edge(HAIR_FREQ, HAIR_FREQ, 42, 0.9)
    _, fine = g.cell_edge(FINE_HAIR_FREQ, FINE_HAIR_FREQ, 50, 0.9)
    return coarse, fine, 0.0


def rosette_fields(g):
    """R rosette and small shard height, G cluster random, B fine facet noise."""
    height, cluster = rosette(g, ROSETTE_FREQ, 43)
    shards, _ = rosette(g, SHARD_FREQ, 51)
    return g.math("MAXIMUM", height, g.mul(shards, SHARD_HEIGHT)), cluster, g.noise(150, 150, 44, detail=1.0)


def macro_fields(g):
    """R macro tone noise, G crust grain, B wear path noise."""
    return g.noise(3, 3, 45, detail=3.0), g.noise(24, 24, 46, detail=3.0), g.noise(4, 4, 47, detail=2.0)


def normal_fields(g):
    """R micro rosette height, G fine facet noise, B unused."""
    height, _ = rosette(g, NORMAL_ROSETTE_FREQ, 48)
    return height, g.noise(40, 40, 49, detail=1.0), 0.0
