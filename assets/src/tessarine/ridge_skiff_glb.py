"""Read one ridge skiff GLB for the checks (numpy only, no Blender).

Model axes are the source axes: x width, y forward, z up. glTF axes are x width, y up, -z forward, so
model = (gx, -gz, gy). `Model` gives node matrices, part vertices and triangles, colours, UVs and the embedded images.
"""

import os
import struct
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools"))
import compare_glb as glb

PREFIX = "ridge_skiff_"
STATES = (("ridge-skiff.glb", 100), ("ridge-skiff-wear60.glb", 60), ("ridge-skiff-wear25.glb", 25), ("ridge-skiff-wreck.glb", 0))
GLTF_TO_MODEL = np.array([[1.0, 0, 0, 0], [0, 0, -1.0, 0], [0, 1.0, 0, 0], [0, 0, 0, 1.0]])


def to_model(points):
    return np.c_[points[:, 0], -points[:, 2], points[:, 1]]


class Model:
    def __init__(self, path):
        self.path = path
        self.document, self.binary = glb.read_glb(path)
        self.nodes = self.document["nodes"]
        self.world = glb.world_matrices(self.document)
        self.index = {node["name"]: i for i, node in enumerate(self.nodes)}
        self.parent = {child: i for i, node in enumerate(self.nodes) for child in node.get("children", [])}

    def parts(self):
        return {name.removeprefix(PREFIX): i for name, i in self.index.items() if "mesh" in self.nodes[i]}

    def primitive(self, node):
        return self.document["meshes"][self.nodes[node]["mesh"]]["primitives"][0]

    def attribute(self, node, name):
        return glb.accessor(self.document, self.binary, self.primitive(node)["attributes"][name])

    def local_vertices(self, node):
        return self.attribute(node, "POSITION").astype(np.float64)

    def world_vertices(self, node):
        local = self.local_vertices(node)
        return to_model((np.c_[local, np.ones(len(local))] @ self.world[node].T)[:, :3])

    def indices(self, node):
        return glb.accessor(self.document, self.binary, self.primitive(node)["indices"]).ravel().reshape(-1, 3)

    def triangles(self, node):
        return self.world_vertices(node)[self.indices(node)]

    def corner_colours(self, node):
        values = self.attribute(node, "COLOR_0")
        scale = float(np.iinfo(values.dtype).max) if np.issubdtype(values.dtype, np.integer) else 1.0
        return values.astype(np.float64) / scale

    def uvs(self, node):
        return self.attribute(node, "TEXCOORD_0").astype(np.float64)

    def pivot(self, node):
        return to_model(self.world[node][:3, 3][None, :])[0]

    def axis(self, node):
        """The node's local +Y in model axes (Blender local +Y is glTF local -Z)."""
        return to_model(-self.world[node][:3, 2][None, :])[0]

    def anchor(self, name):
        return self.pivot(self.index[name])

    def all_triangles(self):
        return np.vstack([self.triangles(i) for i in self.parts().values()])

    def images(self):
        out = []
        for image in self.document["images"]:
            view = self.document["bufferViews"][image["bufferView"]]
            start = view.get("byteOffset", 0)
            out.append(self.binary[start : start + view["byteLength"]])
        return out


def png_size(blob):
    return struct.unpack_from(">II", blob, 16)


def triangle_count(model):
    return sum(model.document["accessors"][p["indices"]]["count"] // 3 for mesh in model.document["meshes"] for p in mesh["primitives"])


def load_states(directory):
    return [(wear, Model(os.path.join(directory, name))) for name, wear in STATES]
