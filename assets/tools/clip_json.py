"""Helpers shared by the sidecar clip writers (pure Python and numpy, no Blender): the Prettier layout and the GLB readers."""

import json
import re

import numpy as np

from compare_glb import accessor


EXPONENT_PADDING = re.compile(r"e([+-])0+(\d)")


def compact(value, depth=0):
    """JSON laid out as Prettier prints it: objects and lists of lists broken over lines, number lists on one line."""
    pad, outer = "  " * (depth + 1), "  " * depth
    if isinstance(value, dict) and not value:
        return "{}"
    if isinstance(value, dict):
        rows = [f"{pad}{json.dumps(key)}: {compact(item, depth + 1)}" for key, item in sorted(value.items())]
        return "{\n" + ",\n".join(rows) + "\n" + outer + "}"
    if value and isinstance(value, list) and all(isinstance(item, list) for item in value):
        rows = [pad + compact(item, depth + 1) for item in value]
        return "[\n" + ",\n".join(rows) + "\n" + outer + "]"
    return EXPONENT_PADDING.sub(r"e\1\2", json.dumps(value, separators=(", ", ": ")))


def primitives(document, node):
    return document["meshes"][node["mesh"]]["primitives"]


def node_points(document, binary, node):
    """The node's mesh vertices around its own origin (glTF axes), shape (n, 3)."""
    return np.vstack([accessor(document, binary, p["attributes"]["POSITION"]).astype(np.float64) for p in primitives(document, node)])


def node_triangles(document, binary, node):
    """The node's mesh triangles around its own origin (glTF axes), shape (m, 3, 3)."""
    found = []
    for prim in primitives(document, node):
        points = accessor(document, binary, prim["attributes"]["POSITION"]).astype(np.float64)
        found.append(points[accessor(document, binary, prim["indices"]).astype(int).reshape(-1, 3)])
    return np.concatenate(found)
