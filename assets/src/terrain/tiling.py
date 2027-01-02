"""Tileable procedural nodes for Blender shader graphs.

Every pattern is a function of a point on a flat 4D torus built from the plane position (u, v in 0..1 per repeat),
so Noise and Voronoi are periodic in both axes. Reusable for the glint family.
"""

import math
from typing import NamedTuple

import bpy
import numpy as np

TAU = 2.0 * math.pi


class Surface(NamedTuple):
    tone: object
    height: object
    distance: float


def _feed(socket, value):
    if isinstance(value, (int, float)):
        socket.default_value = value
    else:
        socket.node.id_data.links.new(value, socket)


class Graph:
    def __init__(self, tree, size=None):
        self.size = size
        self.tree = tree
        self.nodes = tree.nodes
        self._cache = {}

    def node(self, kind, **props):
        made = self.nodes.new(kind)
        for key, value in props.items():
            setattr(made, key, value)
        return made

    def math(self, operation, a, b=None, c=None, clamp=False):
        made = self.node("ShaderNodeMath", operation=operation, use_clamp=clamp)
        for index, value in enumerate((a, b, c)):
            if value is not None:
                _feed(made.inputs[index], value)
        return made.outputs[0]

    def add(self, a, b):
        return self.math("ADD", a, b)

    def sub(self, a, b):
        return self.math("SUBTRACT", a, b)

    def mul(self, a, b):
        return self.math("MULTIPLY", a, b)

    def fract(self, a):
        return self.math("FRACT", a)

    def clamp01(self, a):
        return self.math("ADD", a, 0.0, clamp=True)

    def lerp(self, a, b, fac):
        return self.add(a, self.mul(self.sub(b, a), fac))

    def smoothstep(self, edge0, edge1, value):
        made = self.node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP", clamp=True)
        _feed(made.inputs["Value"], value)
        _feed(made.inputs["From Min"], edge0)
        _feed(made.inputs["From Max"], edge1)
        return made.outputs["Result"]

    def position(self):
        return self._once("position", lambda: self.node("ShaderNodeNewGeometry").outputs["Position"])

    def uv(self):
        def split():
            made = self.node("ShaderNodeSeparateXYZ")
            self.tree.links.new(self.position(), made.inputs[0])
            return made.outputs[0], made.outputs[1]

        return self._once("uv", split)

    def _once(self, key, make):
        if key not in self._cache:
            self._cache[key] = make()
        return self._cache[key]

    def _circle(self, axis_value):
        angle = self.mul(axis_value, TAU)
        return self.math("COSINE", angle), self.math("SINE", angle)

    def torus(self, freq_u, freq_v, seed):
        """Return (vector socket, w socket) of the 4D torus point; freq is features per repeat on each axis."""
        u, v = self.uv()
        cos_a, sin_a = self._once("circle_u", lambda: self._circle(u))
        cos_b, sin_b = self._once("circle_v", lambda: self._circle(v))
        ra, rb = freq_u / TAU, freq_v / TAU
        offset = (seed * 7.31, seed * 3.17, seed * 5.53, seed * 9.11)
        vector = self.node("ShaderNodeCombineXYZ")
        for index, (circle, radius) in enumerate(((cos_a, ra), (sin_a, ra), (cos_b, rb))):
            _feed(vector.inputs[index], self.math("MULTIPLY_ADD", circle, radius, offset[index]))
        w = self.math("MULTIPLY_ADD", sin_b, rb, offset[3])
        return vector.outputs[0], w

    def noise(self, freq_u, freq_v, seed, detail=2.0, roughness=0.5, distortion=0.0):
        vector, w = self.torus(freq_u, freq_v, seed)
        made = self.node("ShaderNodeTexNoise", noise_dimensions="4D", normalize=True)
        _feed(made.inputs["Vector"], vector)
        _feed(made.inputs["W"], w)
        _feed(made.inputs["Scale"], 1.0)
        _feed(made.inputs["Detail"], detail)
        _feed(made.inputs["Roughness"], roughness)
        _feed(made.inputs["Distortion"], distortion)
        return made.outputs["Fac"]

    def voronoi(self, freq_u, freq_v, seed, feature="F1", randomness=1.0, metric="EUCLIDEAN"):
        vector, w = self.torus(freq_u, freq_v, seed)
        made = self.node("ShaderNodeTexVoronoi", voronoi_dimensions="4D", feature=feature, distance=metric)
        _feed(made.inputs["Vector"], vector)
        _feed(made.inputs["W"], w)
        _feed(made.inputs["Scale"], 1.0)
        _feed(made.inputs["Randomness"], randomness)
        return made

    def cell_edge(self, freq_u, freq_v, seed, randomness=1.0, metric="EUCLIDEAN"):
        """Return (F1 node, edge distance F2 - F1); edge distance is 0 on cell borders."""
        first = self.voronoi(freq_u, freq_v, seed, "F1", randomness, metric)
        second = self.voronoi(freq_u, freq_v, seed, "F2", randomness, metric)
        return first, self.sub(second.outputs["Distance"], first.outputs["Distance"])

    def facet_tilt(self, cell, strength):
        """Planar facet per Voronoi cell: the offset from the cell point dotted with a random direction taken from the cell colour."""
        point = cell.inputs["Vector"].links[0].from_socket
        offset = self.node("ShaderNodeVectorMath", operation="SUBTRACT")
        self.tree.links.new(point, offset.inputs[0])
        self.tree.links.new(cell.outputs["Position"], offset.inputs[1])
        direction = self.node("ShaderNodeVectorMath", operation="SUBTRACT")
        self.tree.links.new(cell.outputs["Color"], direction.inputs[0])
        direction.inputs[1].default_value = (0.5, 0.5, 0.5)
        along = self.node("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        self.tree.links.new(offset.outputs["Vector"], along.inputs[0])
        self.tree.links.new(direction.outputs["Vector"], along.inputs[1])
        return self.mul(along.outputs["Value"], strength)

    def profile(self, value, stops):
        """Piecewise-linear scalar profile; stops is [(position, level)]."""
        ramp = self.node("ShaderNodeValToRGB")
        ramp.color_ramp.interpolation = "LINEAR"
        elements = ramp.color_ramp.elements
        while len(elements) < len(stops):
            elements.new(0.5)
        for element, (position, level) in zip(elements, stops, strict=True):
            element.position = position
            element.color = (level, level, level, 1.0)
        _feed(ramp.inputs["Fac"], value)
        return self.math("ADD", ramp.outputs["Color"], 0.0)

    def palette_ramp(self, tone, codes, to_linear):
        """Colour ramp from (base, shade, highlight) hex: tone 0 is shade, 0.5 base, 1 highlight."""
        base, shade, highlight = codes
        ramp = self.node("ShaderNodeValToRGB")
        ramp.color_ramp.interpolation = "LINEAR"
        elements = ramp.color_ramp.elements
        elements.new(0.5)
        for element, position, code in zip(elements, (0.0, 0.5, 1.0), (shade, base, highlight), strict=True):
            element.position = position
            element.color = (*to_linear(code), 1.0)
        _feed(ramp.inputs["Fac"], tone)
        return ramp.outputs["Color"]

    def field(self, values):
        """Scalar texture of a precomputed periodic numpy field (row = y, column = x, one texel per bake pixel), looked up at the plane position."""
        size = values.shape[0]
        image = bpy.data.images.new(f"field{len(bpy.data.images)}", size, size, alpha=False, float_buffer=True)
        image.colorspace_settings.name = "Non-Color"
        rgba = np.repeat(values.astype(np.float32)[..., None], 4, axis=-1)
        image.pixels.foreach_set(rgba.ravel())
        made = self.node("ShaderNodeTexImage", interpolation="Closest", extension="REPEAT")
        made.image = image
        self.tree.links.new(self.position(), made.inputs["Vector"])
        return self.math("ADD", made.outputs["Color"], 0.0)

    def hash_of(self, value):
        made = self.node("ShaderNodeTexWhiteNoise", noise_dimensions="1D")
        _feed(made.inputs["W"], value)
        return made.outputs["Value"]


def new_graph(size=None):
    material = bpy.data.materials.new("terrain")
    material.use_nodes = True
    material.node_tree.nodes.clear()
    return Graph(material.node_tree, size), material
