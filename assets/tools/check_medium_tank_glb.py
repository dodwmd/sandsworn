#!/usr/bin/env python3
"""Validate the medium tank GLBs: one material, vertex attributes, three 512 px maps, triangle budget, envelope,
base at 0, and anchor_muzzle at the barrel tip.

python3 check_medium_tank_glb.py <dir containing the medium-tank*.glb files>
Needs numpy: nix-shell -p python3Packages.numpy --run "python3 assets/tools/check_medium_tank_glb.py public/models/meridian/units"
glTF axes: x width, y up, -z forward.
"""

import os
import struct
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compare_glb as glb

STATES = {"medium-tank.glb": 100, "medium-tank-wear60.glb": 60, "medium-tank-wear25.glb": 25, "medium-tank-wreck.glb": 0}
ATTRIBUTES = {"POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"}
MAX_TRIS = 1500
ENVELOPE = {"width": (0.9, 1.1), "height": (0.65, 0.90), "length": (1.6, 1.9)}
MUZZLE_RADIUS = 0.07
TIP_TOLERANCE = 0.003
BASE_TOLERANCE = 0.02
LOWER_SLACK = 0.95


def png_size(document, binary, image):
    start = document["bufferViews"][image["bufferView"]].get("byteOffset", 0)
    return struct.unpack_from(">II", binary, start + 16)


def world_vertices(document, binary, wanted):
    matrices = glb.world_matrices(document)
    out = []
    for index, node in enumerate(document["nodes"]):
        if "mesh" in node and wanted(node["name"]):
            for primitive in document["meshes"][node["mesh"]]["primitives"]:
                pos = glb.accessor(document, binary, primitive["attributes"]["POSITION"]).astype(np.float64)
                out.append((np.c_[pos, np.ones(len(pos))] @ matrices[index].T)[:, :3])
    return np.vstack(out)


def triangle_count(document):
    return sum(document["accessors"][p["indices"]]["count"] // 3 for mesh in document["meshes"] for p in mesh["primitives"])


def check_structure(document, binary, name):
    assert len(document["materials"]) == 1, f"{name}: materials"
    for mesh in document["meshes"]:
        for primitive in mesh["primitives"]:
            assert set(primitive["attributes"]) == ATTRIBUTES, f"{name}: attributes {set(primitive['attributes'])}"
    sizes = {png_size(document, binary, image) for image in document["images"]}
    assert sizes == {(512, 512)}, f"{name}: map sizes {sizes}"
    assert triangle_count(document) <= MAX_TRIS, f"{name}: {triangle_count(document)} tris"


def check_envelope(document, binary, name):
    pts = world_vertices(document, binary, lambda n: True)
    low, high = pts.min(axis=0), pts.max(axis=0)
    size = {"width": high[0] - low[0], "height": high[1] - low[1], "length": high[2] - low[2]}
    for key, (lo, hi) in ENVELOPE.items():
        assert lo * LOWER_SLACK <= size[key] <= hi * 1.0001, f"{name}: {key} {size[key]:.3f}"
    assert abs(low[1]) < BASE_TOLERANCE, f"{name}: base at {low[1]:.3f}"
    return size


def check_muzzle(document, binary, name):
    matrices = glb.world_matrices(document)
    anchor = next(matrices[i][:3, 3] for i, n in enumerate(document["nodes"]) if n["name"] == "anchor_muzzle")
    barrel = world_vertices(document, binary, lambda n: "barrel" in n)
    axis = anchor - barrel.mean(axis=0)
    axis /= np.linalg.norm(axis)
    assert (np.linalg.norm(barrel - anchor, axis=1) < MUZZLE_RADIUS).any(), f"{name}: anchor_muzzle is not on the barrel"
    reach = float(((barrel - anchor) @ axis).max())
    assert abs(reach) < TIP_TOLERANCE, f"{name}: anchor_muzzle {reach:+.4f} from the barrel tip"
    return reach


def main():
    for file, wear in STATES.items():
        document, binary = glb.read_glb(os.path.join(sys.argv[1], file))
        check_structure(document, binary, file)
        size = check_envelope(document, binary, file)
        reach = check_muzzle(document, binary, file)
        print(f"GLB_OK wear={wear} tris={triangle_count(document)} length={size['length']:.2f} muzzle_offset={reach:+.4f}")


main()
