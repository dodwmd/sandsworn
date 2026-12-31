#!/usr/bin/env python3
"""Compare two GLBs by their (position, UV) triangle corners, independent of vertex, triangle and node order.

python3 compare_glb.py <a.glb> <b.glb>   exit 0 when identical, 1 when they differ.
Positions are in world space (node translation, rotation and scale applied), rounded to 4 decimals.
"""

import json
import struct
import sys

import numpy as np

DECIMALS = 4
COMPONENT_DTYPES = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
TYPE_WIDTHS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def read_glb(path):
    data = open(path, "rb").read()
    length = struct.unpack_from("<I", data, 8)[0]
    offset, document, binary = 12, None, b""
    while offset < length:
        size, kind = struct.unpack_from("<I4s", data, offset)
        chunk = data[offset + 8 : offset + 8 + size]
        if kind == b"JSON":
            document = json.loads(chunk)
        elif kind == b"BIN\x00":
            binary = chunk
        offset += 8 + size
    return document, binary


def accessor(document, binary, index):
    spec = document["accessors"][index]
    view = document["bufferViews"][spec["bufferView"]]
    width = TYPE_WIDTHS[spec["type"]]
    dtype = np.dtype(COMPONENT_DTYPES[spec["componentType"]])
    start = view.get("byteOffset", 0) + spec.get("byteOffset", 0)
    stride = view.get("byteStride", width * dtype.itemsize)
    count = spec["count"]
    raw = np.frombuffer(binary, np.uint8, count=stride * count, offset=start).reshape(count, stride)
    return raw[:, : width * dtype.itemsize].copy().view(dtype).reshape(count, width)


def node_matrix(node):
    if "matrix" in node:
        return np.array(node["matrix"], np.float64).reshape(4, 4).T
    x, y, z, w = node.get("rotation", [0, 0, 0, 1])
    rotation = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])
    matrix = np.eye(4)
    matrix[:3, :3] = rotation * np.array(node.get("scale", [1, 1, 1]))
    matrix[:3, 3] = node.get("translation", [0, 0, 0])
    return matrix


def world_matrices(document):
    nodes = document["nodes"]
    parents = {child: i for i, node in enumerate(nodes) for child in node.get("children", [])}

    def world(index):
        local = node_matrix(nodes[index])
        return local if index not in parents else world(parents[index]) @ local

    return [world(i) for i in range(len(nodes))]


def primitive_triangles(document, binary, primitive, matrix):
    attributes = primitive["attributes"]
    positions = accessor(document, binary, attributes["POSITION"]).astype(np.float64)
    positions = (np.c_[positions, np.ones(len(positions))] @ matrix.T)[:, :3]
    coords = accessor(document, binary, attributes["TEXCOORD_0"]).astype(np.float64)
    if "indices" in primitive:
        order = accessor(document, binary, primitive["indices"]).ravel()
    else:
        order = np.arange(len(positions))
    corners = np.round(np.c_[positions, coords][order], DECIMALS) + 0.0
    return [tuple(sorted(map(tuple, tri))) for tri in corners.reshape(-1, 3, 5)]


def triangle_multiset(path):
    document, binary = read_glb(path)
    matrices = world_matrices(document)
    triangles = []
    for index, node in enumerate(document["nodes"]):
        if "mesh" in node:
            for primitive in document["meshes"][node["mesh"]]["primitives"]:
                triangles += primitive_triangles(document, binary, primitive, matrices[index])
    return sorted(triangles)


def main():
    first, second = triangle_multiset(sys.argv[1]), triangle_multiset(sys.argv[2])
    if first == second:
        print(f"GLB_SAME triangles={len(first)} {sys.argv[1]} {sys.argv[2]}")
        return 0
    differing = len(set(first) ^ set(second))
    print(f"GLB_DIFFERENT triangles={len(first)} vs {len(second)}, {differing} corner sets differ")
    return 1


if __name__ == "__main__":
    sys.exit(main())
