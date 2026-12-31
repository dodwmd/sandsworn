#!/usr/bin/env python3
"""Validate the four scout buggy GLBs: structure, budget, envelope, node tree, pivots on joints, recoil axis, damage order.
Keep this next to the model sources; assets/tools/check_*.py are shared (see the generic GLB check backlog issue).

python3 check_scout_buggy_glb.py <dir containing the scout-buggy*.glb files>
Needs numpy: nix-shell -p python3Packages.numpy --run "python3 assets/src/meridian/check_scout_buggy_glb.py public/models/meridian/units"
glTF axes: x width, y up, -z forward. Blender local -Y (recoil) is glTF local +Z, Blender local +Y (barrel) is glTF local -Z.
"""

import os
import struct
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools"))
import compare_glb as glb

STATES = (("scout-buggy.glb", 100), ("scout-buggy-wear60.glb", 60), ("scout-buggy-wear25.glb", 25), ("scout-buggy-wreck.glb", 0))
ATTRIBUTES = {"POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"}
MAX_TRIS = 1500
ENVELOPE = {"width": (0.65, 0.75), "length": (1.0, 1.1), "height": (0.50, 0.60)}
LOWER_SLACK = 0.95
BASE_TOLERANCE = 0.005
JOINT_TOLERANCE = 0.001
AXIS_TOLERANCE = 0.001
RECOIL = 0.04
BARREL_LENGTH = 0.53
BODY_RIDERS = ("stowage", "bonnet", "bullbar", "cage", "front_hoop", "rear_plate", "door", "gun_mount", "gun", "fender", "exhaust", "headlamps")
ANCHOR_OWNERS = {"anchor_muzzle": "gun", "anchor_exhaust": "exhaust", "smoke_engine": "body", "smoke_cab": "body"}
PREFIX = "scout_buggy_"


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

    def primitives(self, node):
        return self.document["meshes"][self.nodes[node]["mesh"]]["primitives"]

    def local_vertices(self, node):
        return np.vstack([glb.accessor(self.document, self.binary, p["attributes"]["POSITION"]).astype(np.float64) for p in self.primitives(node)])

    def world_vertices(self, node):
        local = self.local_vertices(node)
        return (np.c_[local, np.ones(len(local))] @ self.world[node].T)[:, :3]

    def anchor(self, name):
        return self.world[self.index[name]][:3, 3]


def png_size(model, image):
    view = model.document["bufferViews"][image["bufferView"]]
    return struct.unpack_from(">II", model.binary, view.get("byteOffset", 0) + 16)


def triangle_count(model):
    return sum(model.document["accessors"][p["indices"]]["count"] // 3 for mesh in model.document["meshes"] for p in mesh["primitives"])


def check_structure(model, label):
    document = model.document
    assert len(document["materials"]) == 1, f"{label}: materials"
    attributes = {tuple(sorted(p["attributes"])) for mesh in document["meshes"] for p in mesh["primitives"]}
    assert attributes == {tuple(sorted(ATTRIBUTES))}, f"{label}: attributes {attributes}"
    sizes = [png_size(model, image) for image in document["images"]]
    assert len(sizes) == 3 and set(sizes) == {(512, 512)}, f"{label}: maps {sizes}"
    tris = triangle_count(model)
    assert tris <= MAX_TRIS, f"{label}: {tris} tris"
    return tris


def check_envelope(model, label):
    points = np.vstack([model.world_vertices(i) for i in model.parts().values()])
    low, high = points.min(axis=0), points.max(axis=0)
    size = {"width": high[0] - low[0], "height": high[1] - low[1], "length": high[2] - low[2]}
    for key, (lo, hi) in ENVELOPE.items():
        assert lo * LOWER_SLACK <= size[key] <= hi * 1.0001, f"{label}: {key} {size[key]:.3f}"
    assert abs(low[1]) < BASE_TOLERANCE, f"{label}: base at {low[1]:.4f}"
    assert model.anchor("anchor_muzzle")[2] < (low[2] + high[2]) / 2, f"{label}: the muzzle is not toward -z (+Y forward in Blender)"
    return size


def check_tree(model, label):
    parts = model.parts()
    body = parts["body"]
    for name, node in parts.items():
        riding = name != "body" and any(name == r or name.startswith(r + "_") for r in BODY_RIDERS)
        expected = body if riding else None
        assert model.parent.get(node) == expected, f"{label}: {name} parent {model.parent.get(node)} expected {expected}"
    for anchor, owner in ANCHOR_OWNERS.items():
        if anchor in model.index:
            parent = model.parent.get(model.index[anchor])
            assert parent == parts[owner], f"{label}: {anchor} is not under {owner}"
    assert "anchor_muzzle" in model.index and "anchor_exhaust" in model.index, f"{label}: anchors"


def distances_from_pivot(model, node):
    """Sorted distances from the node's pivot to every distinct vertex: unchanged by any rigid move of the part."""
    points = np.unique(np.round(model.world_vertices(node), 4), axis=0)
    return np.sort(np.linalg.norm(points - model.world[node][:3, 3], axis=1))


def check_joints(model, rest, label):
    """A pivot keeps its rest distance to every vertex of its part; a wheel's pivot is its axle centre."""
    for name, node in model.parts().items():
        if name == "debris":
            continue
        if name.startswith("wheel_"):
            points = model.world_vertices(node)
            centre = (points.min(axis=0) + points.max(axis=0)) / 2
            assert np.abs(centre - model.world[node][:3, 3]).max() < JOINT_TOLERANCE, f"{label}: {name} pivot is not the axle centre"
            continue
        now, then = distances_from_pivot(model, node), distances_from_pivot(rest, rest.parts()[name])
        assert len(now) == len(then) and np.abs(now - then).max() < JOINT_TOLERANCE, f"{label}: {name} pivot is off its joint"


def barrel_axis(model, gun_node):
    """Principal direction of the barrel tube vertices (more than 0.1 ahead of the trunnion), pointing to the muzzle."""
    local = model.local_vertices(gun_node)
    tube = local[local[:, 2] < -0.1]
    world = (np.c_[tube, np.ones(len(tube))] @ model.world[gun_node].T)[:, :3]
    centred = world - world.mean(axis=0)
    axis = np.linalg.svd(centred, full_matrices=False)[2][0]
    forward = model.anchor("anchor_muzzle") - model.world[gun_node][:3, 3]
    return axis if axis @ forward > 0 else -axis


def check_gun_axis(model, label):
    gun = model.parts()["gun"]
    world = model.world[gun]
    anchor = np.linalg.inv(world) @ np.append(model.anchor("anchor_muzzle"), 1.0)
    assert abs(anchor[0]) < AXIS_TOLERANCE and abs(anchor[1]) < AXIS_TOLERANCE, f"{label}: muzzle is off the node axis {anchor[:3]}"
    assert abs(-anchor[2] - BARREL_LENGTH) < AXIS_TOLERANCE, f"{label}: muzzle {-anchor[2]:.4f} from the trunnion"
    node_forward = -world[:3, 2] / np.linalg.norm(world[:3, 2])
    tilt = float(np.degrees(np.arccos(np.clip(node_forward @ barrel_axis(model, gun), -1.0, 1.0))))
    assert tilt < 0.5, f"{label}: barrel geometry is {tilt:.2f} deg off the node axis"
    return recoil_check(model, gun, label), tilt


def recoil_check(model, gun, label):
    """Move the gun node back along its local -Y (glTF +Z) and read where anchor_muzzle ends up."""
    node = dict(model.nodes[gun])
    matrix = glb.node_matrix(node)
    before = model.anchor("anchor_muzzle").copy()
    backed = list(model.document["nodes"])
    backed[gun] = dict(node, translation=list(node.get("translation", [0, 0, 0]) + matrix[:3, :3] @ np.array([0.0, 0.0, RECOIL])))
    backed[gun].pop("matrix", None)
    moved = glb.world_matrices({"nodes": backed})[model.index["anchor_muzzle"]][:3, 3]
    axis = barrel_axis(model, gun)
    delta = moved - before
    assert abs(delta @ axis + RECOIL) < 2e-4 and np.linalg.norm(delta - (delta @ axis) * axis) < 2e-4, f"{label}: recoil leaves the barrel axis"
    return float(delta @ axis)


def check_damage_order(models):
    """Parts only disappear and a squashed wheel never rounds out again (the per-part table is checked at its source)."""
    rest = models[0][1]
    flat = {}
    gone = set()
    for label, model in models:
        parts = model.parts()
        assert not gone & set(parts), f"{label}: {sorted(gone & set(parts))} reappear"
        gone |= set(rest.parts()) - set(parts)
        for name, node in parts.items():
            if name.startswith("wheel_"):
                points = model.world_vertices(node)
                height = float(points[:, 1].max() - points[:, 1].min())
                assert height <= flat.get(name, height) + JOINT_TOLERANCE, f"{label}: {name} rounds out again"
                flat[name] = min(height, flat.get(name, height))
    return flat


def main(directory):
    models = [(f"wear{wear}", Model(os.path.join(directory, name))) for name, wear in STATES]
    rest = models[0][1]
    for label, model in models:
        tris = check_structure(model, label)
        size = check_envelope(model, label)
        check_tree(model, label)
        check_joints(model, rest, label)
        recoil, tilt = check_gun_axis(model, label)
        print(f"GLB_OK {label} tris={tris} w={size['width']:.3f} l={size['length']:.3f} h={size['height']:.3f} "
              f"recoil_along_axis={recoil:+.4f} barrel_vs_node_axis={tilt:.3f}deg")
    flat = check_damage_order(models)
    print("DAMAGE_ORDER_OK wheel heights at the end " + " ".join(f"{n}={v:.3f}" for n, v in sorted(flat.items())))
    print("SCOUT_BUGGY_GLB_CHECK_PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
