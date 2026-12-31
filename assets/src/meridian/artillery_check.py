#!/usr/bin/env python3
"""Validate the four artillery GLBs without Blender.

python3 artillery_check.py <dir containing the artillery*.glb files>
Needs numpy: nix-shell -p python3Packages.numpy --run "python3 -I assets/src/meridian/artillery_check.py public/models/meridian/units"
Checks per GLB: one material, vertex attributes, three 512 px maps, triangle budget, the chapter 00 1.3 artillery box
(1.60 x 0.90 x 0.75, never over on length or width, at most 5% under), base at 0, +Y forward, muzzle anchor on the
barrel tip, recoil along the barrel axis, anchors on their host part. Across the four GLBs: every part's damage only
grows from wear 100 to the wreck. glTF axes: x width, y up, -z forward.
"""

import os
import struct
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools"))
import compare_glb as glb

STATES = {"artillery.glb": 100, "artillery-wear60.glb": 60, "artillery-wear25.glb": 25, "artillery-wreck.glb": 0}
PREFIX = "artillery_"
ATTRIBUTES = {"POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"}
MAX_TRIS = 1500
TARGET = {"length": 1.60, "width": 0.90, "height": 0.75}
OVER_TOLERANCE = 0.002
UNDER_SHARE = 0.05
BASE_TOLERANCE = 0.02
TIP_TOLERANCE = 0.01
MUZZLE_RADIUS = 0.07
AXIS_TOLERANCE_DEGREES = 1.0
AXIS_GAP = 1.15
ROTATION_STEP_DEGREES = 0.7
OFFSET_STEP = 0.003
SHAPE_CHANGES = ("barrel", "exhaust")
ANCHOR_HOSTS = {
    "smoke_hull": (("hull",), 0.03),
    "anchor_exhaust": (("exhaust",), 0.06),
    "smoke_bin": (("bin", "hatch"), 0.08),
    "smoke_cradle": (("cradle", "shield", "barrel"), 0.10),
}
SAMPLE_SPACING = 0.02


class Model:
    def __init__(self, path):
        self.name = os.path.basename(path)
        self.document, self.binary = glb.read_glb(path)
        self.matrices = glb.world_matrices(self.document)
        self.nodes = {n["name"]: i for i, n in enumerate(self.document["nodes"])}

    def mesh_nodes(self):
        return {n["name"][len(PREFIX) :]: i for i, n in enumerate(self.document["nodes"]) if "mesh" in n}

    def corners(self, index):
        """World triangle corners in triangle order, shape (triangles * 3, 3)."""
        out = []
        for primitive in self.document["meshes"][self.document["nodes"][index]["mesh"]]["primitives"]:
            pos = glb.accessor(self.document, self.binary, primitive["attributes"]["POSITION"]).astype(np.float64)
            order = glb.accessor(self.document, self.binary, primitive["indices"]).ravel()
            out.append(pos[order])
        pts = np.vstack(out)
        return (np.c_[pts, np.ones(len(pts))] @ self.matrices[index].T)[:, :3]

    def vertices(self, wanted=lambda name: True):
        pts = [self.corners(i) for name, i in self.mesh_nodes().items() if wanted(name)]
        return np.vstack(pts)

    def anchor(self, name):
        return self.matrices[self.nodes[name]][:3, 3]

    def triangles(self):
        return sum(self.document["accessors"][p["indices"]]["count"] // 3 for m in self.document["meshes"] for p in m["primitives"])


def png_size(model, image):
    start = model.document["bufferViews"][image["bufferView"]].get("byteOffset", 0)
    return struct.unpack_from(">II", model.binary, start + 16)


def check_structure(model):
    document = model.document
    assert len(document["materials"]) == 1, f"{model.name}: materials"
    for mesh in document["meshes"]:
        for primitive in mesh["primitives"]:
            assert set(primitive["attributes"]) == ATTRIBUTES, f"{model.name}: attributes {set(primitive['attributes'])}"
    sizes = {png_size(model, image) for image in document["images"]}
    assert sizes == {(512, 512)}, f"{model.name}: map sizes {sizes}"
    assert model.triangles() <= MAX_TRIS, f"{model.name}: {model.triangles()} tris"


def check_box(model):
    pts = model.vertices()
    low, high = pts.min(axis=0), pts.max(axis=0)
    size = {"length": high[2] - low[2], "width": high[0] - low[0], "height": high[1] - low[1]}
    for key, target in TARGET.items():
        assert size[key] <= target + OVER_TOLERANCE, f"{model.name}: {key} {size[key]:.3f} over {target}"
        assert size[key] >= target * (1 - UNDER_SHARE), f"{model.name}: {key} {size[key]:.3f} more than 5% under {target}"
    assert abs(low[1]) < BASE_TOLERANCE, f"{model.name}: base at {low[1]:.3f}"
    return size


def barrel_axis(model, name):
    """Principal axis of the part's world vertices, pointing towards -z (glTF forward)."""
    pts = model.vertices(lambda n: n == name)
    values, vectors = np.linalg.eigh(np.cov((pts - pts.mean(axis=0)).T))
    axis = vectors[:, np.argmax(values)]
    return axis if axis[2] < 0 else -axis


def angle_between(a, b):
    return float(np.degrees(np.arccos(np.clip(abs(a @ b) / np.linalg.norm(a) / np.linalg.norm(b), 0.0, 1.0))))


def check_recoil_axis(model):
    index = model.mesh_nodes()["barrel"]
    node_axis = -model.matrices[index][:3, 2]
    error = angle_between(node_axis, barrel_axis(model, "barrel"))
    assert error < AXIS_TOLERANCE_DEGREES, f"{model.name}: recoil axis is {error:.2f} deg off the barrel axis"
    return error


def check_muzzle(model):
    host = "barrel_tip" if "barrel_tip" in model.mesh_nodes() else "barrel"
    pts = model.vertices(lambda n: n == host)
    anchor = model.anchor("anchor_muzzle")
    forward_reach = float(((pts - anchor) @ barrel_axis(model, host)).max())
    assert np.linalg.norm(pts - anchor, axis=1).min() < MUZZLE_RADIUS, f"{model.name}: anchor_muzzle is off the {host}"
    assert abs(forward_reach) < TIP_TOLERANCE, f"{model.name}: anchor_muzzle {forward_reach:+.4f} from the tip"
    parent = parent_of(model, "anchor_muzzle")
    assert parent == PREFIX + host, f"{model.name}: anchor_muzzle parent {parent}"


def parent_of(model, name):
    for node in model.document["nodes"]:
        for child in node.get("children", []):
            if model.document["nodes"][child]["name"] == name:
                return node["name"]
    return None


def triangle_samples(corners):
    out = []
    for tri in corners.reshape(-1, 3, 3):
        steps = max(1, int(np.ceil(max(np.linalg.norm(tri[i] - tri[(i + 1) % 3]) for i in range(3)) / SAMPLE_SPACING)))
        for i in range(steps + 1):
            for j in range(steps + 1 - i):
                u, v = i / steps, j / steps
                out.append(tri[0] + u * (tri[1] - tri[0]) + v * (tri[2] - tri[0]))
    return np.array(out)


def check_anchor_hosts(model):
    samples = {name: triangle_samples(model.corners(i)) for name, i in model.mesh_nodes().items()}
    for anchor, (hosts, reach) in ANCHOR_HOSTS.items():
        if anchor not in model.nodes:
            continue
        point = model.anchor(anchor)
        nearest = min(samples, key=lambda n: np.linalg.norm(samples[n] - point, axis=1).min())
        distance = float(np.linalg.norm(samples[nearest] - point, axis=1).min())
        assert nearest in hosts and distance <= reach, f"{model.name}: {anchor} is {distance:.3f} from {nearest}"


def principal_frame(points):
    values, vectors = np.linalg.eigh(np.cov(points.T))
    order = np.argsort(values)[::-1]
    return values[order], vectors[:, order]


def rotation_vector(rotation):
    angle = np.arccos(np.clip((np.trace(rotation) - 1) / 2, -1.0, 1.0))
    skew = np.array([rotation[2, 1] - rotation[1, 2], rotation[0, 2] - rotation[2, 0], rotation[1, 0] - rotation[0, 1]])
    norm = np.linalg.norm(skew)
    return np.degrees(angle) * skew / norm if norm > 1e-9 else np.zeros(3)


def aligned_frame(vectors, reference):
    first = vectors[:, 0] * np.sign(vectors[:, 0] @ reference[:, 0])
    second = vectors[:, 1] * np.sign(vectors[:, 1] @ reference[:, 1])
    return np.c_[first, second, np.cross(first, second)]


def frame_rotation(before, after):
    """Rotation vector (degrees) from the part's principal frame at wear 100 to now; axes without a clear gap are ignored."""
    (before_values, before_frame), (_, after_frame) = principal_frame(before), principal_frame(after)
    if before_values[0] < AXIS_GAP * before_values[1]:
        return np.zeros(3)
    if before_values[1] < AXIS_GAP * before_values[2]:
        cross = np.cross(before_frame[:, 0], after_frame[:, 0] * np.sign(after_frame[:, 0] @ before_frame[:, 0]))
        angle = np.arcsin(np.clip(np.linalg.norm(cross), 0.0, 1.0))
        return np.degrees(angle) * cross / max(np.linalg.norm(cross), 1e-12)
    reference = np.c_[before_frame[:, 0], before_frame[:, 1], np.cross(before_frame[:, 0], before_frame[:, 1])]
    return rotation_vector(aligned_frame(after_frame, before_frame) @ reference.T)


def motions(models):
    """Per part: for each wear state, (rotation vector, centroid offset) against wear 100, or None when the part is absent."""
    base = models[0]
    out = {}
    for name, index in base.mesh_nodes().items():
        if name in SHAPE_CHANGES:
            continue
        before = np.unique(np.round(base.corners(index), 5), axis=0)
        row = [(np.zeros(3), np.zeros(3))]
        for model in models[1:]:
            other = model.mesh_nodes().get(name)
            after = None if other is None else np.unique(np.round(model.corners(other), 5), axis=0)
            row.append(None if after is None else (frame_rotation(before, after), after.mean(axis=0) - before.mean(axis=0)))
        out[name] = row
    return out


def step_problem(previous, current, tolerance):
    for axis in range(3):
        grew = abs(current[axis]) >= abs(previous[axis]) - tolerance
        flipped = abs(previous[axis]) > tolerance and abs(current[axis]) > tolerance and previous[axis] * current[axis] < 0
        if not grew or flipped:
            return f"axis {axis} {previous[axis]:+.4f} -> {current[axis]:+.4f}"
    return None


def check_monotonic(models):
    problems = []
    for name, row in motions(models).items():
        known = [(models[i].name, m) for i, m in enumerate(row) if m is not None]
        for (_, before), (label, after) in zip(known, known[1:]):
            for kind, tolerance, index in (("rotation", ROTATION_STEP_DEGREES, 0), ("offset", OFFSET_STEP, 1)):
                problem = step_problem(before[index], after[index], tolerance)
                if problem:
                    problems.append(f"{name} {kind} at {label}: {problem}")
    assert not problems, "damage is not cumulative:\n  " + "\n  ".join(problems)


def main():
    models = [Model(os.path.join(sys.argv[1], file)) for file in STATES]
    for model, wear in zip(models, STATES.values()):
        check_structure(model)
        size = check_box(model)
        error = check_recoil_axis(model)
        check_muzzle(model)
        check_anchor_hosts(model)
        print(f"GLB_OK wear={wear} tris={model.triangles()} L={size['length']:.3f} W={size['width']:.3f} H={size['height']:.3f} recoil_axis_error={error:.3f}deg")
    check_monotonic(models)
    print("DAMAGE_CUMULATIVE")


if __name__ == "__main__":
    main()
