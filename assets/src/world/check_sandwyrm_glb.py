#!/usr/bin/env python3
"""Validate the four sandwyrm GLBs: structure, budget, envelope, node tree, pivots on joints, anchors, poses, damage order.
Keep this next to the model sources; assets/tools/check_*.py are shared (see the generic GLB check backlog issue).

python3 check_sandwyrm_glb.py <dir containing the sandwyrm*.glb files>
Needs numpy: nix-shell -p python3Packages.numpy --run "python3 assets/src/world/check_sandwyrm_glb.py public/models/world/units"
glTF axes: x width, y up, -z forward. Blender +Z is glTF +Y and Blender +Y is glTF -Z, so a rotation about a Blender
axis is the rotation about the mapped glTF axis by the same angle.
"""

import os
import struct
import sys
import zlib

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
sys.path.insert(0, HERE)
import compare_glb as glb
import sandwyrm_poses as poses

STATES = (("sandwyrm.glb", 100), ("sandwyrm-wear60.glb", 60), ("sandwyrm-wear25.glb", 25), ("sandwyrm-wreck.glb", 0))
ATTRIBUTES = {"POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"}
MAX_TRIS = 1500
MAP_SIZE = 256
ENVELOPE = {"width": (1.14, 1.2), "length": (2.85, 3.0), "height": (0.855, 0.9)}
BASE_TOLERANCE = 0.005
JOINT_TOLERANCE = 0.001
NEAR_PIVOT = 8
HINGES = {"mandible_L": (-0.49, 0.90, 0.18), "mandible_R": (0.49, 0.90, 0.18), "scoop": (0.0, 0.90, 0.07), "head": (0.0, 0.80, 0.30)}
SPRAY = ("anchor_spray_head", "anchor_spray_tail", "anchor_spray_L", "anchor_spray_R")
WEAR_HIDE_MEAN = {100: (0.65, 0.90)}
VISIBLE_HEIGHT = {"idle": (0.10, 0.20), "roam": (0.24, 0.34), "hunt": (0.30, 0.42), "retreat": (0.38, 0.48), "submerged": (-0.2, 0.0)}
DEVOUR_SPAN = (2.0, 3.0)
CONTACT_AREA = 0.0006
CONTACT_BLUE = 0.3
MAX_CONTACT_STREAKS = 10
CROSS_MARGIN = 0.01
SWEEP_STEPS = 12
JAW_STEPS = 9
LIFT_STEPS = 3
LIFT_STEP = 0.01
BREACH_NEAR = 0.1
BREACH_HEAP_HEIGHT = 0.03
HEAP_PEAK_FAR = 0.2
BREACH_POSES = ("idle", "roam", "hunt", "retreat")
HIDE_THRESHOLD = 0.6
OWNERS = {"heap": "collar", "trunk": "collar", "head": "trunk", "mandible_L": "head", "mandible_R": "head", "scoop": "head"}
ANCHOR_OWNERS = {"anchor_bite": "head", "anchor_dust_wound": "wound_04", **{name: "heap" for name in SPRAY}}
PREFIX = "sandwyrm_"
OPEN_JAW = {"mandible_L": 1, "mandible_R": -1}


def blender_to_gltf(vector):
    x, y, z = vector
    return np.array([x, z, -y], np.float64)


def rotation_about(axis, degrees):
    c, s = np.cos(np.radians(degrees)), np.sin(np.radians(degrees))
    matrix = np.eye(4)
    i, j = {"x": (1, 2), "y": (2, 0), "z": (0, 1)}[axis]
    matrix[i, i], matrix[i, j], matrix[j, i], matrix[j, j] = c, -s, s, c
    return matrix


def translation(vector):
    matrix = np.eye(4)
    matrix[:3, 3] = vector
    return matrix


class Model:
    def __init__(self, path):
        self.document, self.binary = glb.read_glb(path)
        self.nodes = self.document["nodes"]
        self.index = {node["name"]: i for i, node in enumerate(self.nodes)}
        self.parent = {child: i for i, node in enumerate(self.nodes) for child in node.get("children", [])}
        self.world = glb.world_matrices(self.document)

    def posed(self, deltas):
        """World matrices with each delta (a 4x4 in the node's own frame) stacked after its local transform."""
        nodes = [dict(node) for node in self.nodes]
        for name, delta in deltas.items():
            node = nodes[self.index[PREFIX + name] if PREFIX + name in self.index else self.index[name]]
            local = glb.node_matrix(node) @ delta
            for key in ("translation", "rotation", "scale"):
                node.pop(key, None)
            node["matrix"] = local.T.flatten().tolist()
        return glb.world_matrices({"nodes": nodes})

    def parts(self):
        return {name.removeprefix(PREFIX): i for name, i in self.index.items() if "mesh" in self.nodes[i]}

    def primitives(self, node):
        return self.document["meshes"][self.nodes[node]["mesh"]]["primitives"]

    def attribute(self, node, name):
        return np.vstack([self.decoded(p["attributes"][name]) for p in self.primitives(node)])

    def decoded(self, index):
        spec = self.document["accessors"][index]
        values = glb.accessor(self.document, self.binary, index).astype(np.float64)
        scale = {5121: 255.0, 5123: 65535.0}.get(spec["componentType"], 1.0) if spec.get("normalized") else 1.0
        return values / scale

    def triangles(self, node, world=None):
        world = self.world if world is None else world
        out = []
        for primitive in self.primitives(node):
            points = glb.accessor(self.document, self.binary, primitive["attributes"]["POSITION"]).astype(np.float64)
            points = (np.c_[points, np.ones(len(points))] @ world[node].T)[:, :3]
            order = glb.accessor(self.document, self.binary, primitive["indices"]).ravel()
            out.append(points[order].reshape(-1, 3, 3))
        return np.vstack(out)

    def vertices(self, node, world=None):
        return np.unique(np.round(self.triangles(node, world).reshape(-1, 3), 5), axis=0)

    def anchor(self, name, world=None):
        return (self.world if world is None else world)[self.index[name]][:3, 3]


def decode_png(data):
    """8-bit RGB or RGBA non-interlaced PNG to an (h, w, channels) array."""
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    offset, chunks = 8, []
    while offset < len(data):
        size, kind = struct.unpack_from(">I4s", data, offset)
        chunks.append((kind, data[offset + 8 : offset + 8 + size]))
        offset += 12 + size
    width, height, depth, colour = struct.unpack(">IIBB", chunks[0][1][:10])
    channels = {2: 3, 6: 4}[colour]
    assert depth == 8
    raw = zlib.decompress(b"".join(c for k, c in chunks if k == b"IDAT"))
    stride = width * channels
    image = np.zeros((height, stride), np.int32)
    previous = np.zeros(stride, np.int32)
    for row in range(height):
        start = row * (stride + 1)
        kind, line = raw[start], np.frombuffer(raw, np.uint8, stride, start + 1).astype(np.int32)
        image[row] = unfilter(kind, line, previous, channels)
        previous = image[row]
    return image.reshape(height, width, channels)


def unfilter(kind, line, previous, bpp):
    out = line.copy()
    if kind == 0:
        return out
    if kind == 2:
        return (out + previous) & 255
    for i in range(len(out)):
        left = out[i - bpp] if i >= bpp else 0
        up = previous[i]
        corner = previous[i - bpp] if i >= bpp else 0
        out[i] = (out[i] + predictor(kind, left, up, corner)) & 255
    return out


def predictor(kind, left, up, corner):
    if kind == 1:
        return left
    if kind == 3:
        return (left + up) // 2
    estimate = left + up - corner
    distances = (abs(estimate - left), abs(estimate - up), abs(estimate - corner))
    return (left, up, corner)[distances.index(min(distances))]


def image_bytes(model, texture_index):
    image = model.document["images"][model.document["textures"][texture_index]["source"]]
    view = model.document["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    return model.binary[start : start + view["byteLength"]]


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
    assert len(sizes) == 3 and set(sizes) == {(MAP_SIZE, MAP_SIZE)}, f"{label}: maps {sizes}"
    pbr = document["materials"][0]["pbrMetallicRoughness"]
    assert document["materials"][0]["occlusionTexture"]["index"] == pbr["metallicRoughnessTexture"]["index"], f"{label}: ORM"
    tris = triangle_count(model)
    assert tris <= MAX_TRIS, f"{label}: {tris} tris"
    return tris


def check_envelope(model, label):
    points = np.vstack([model.vertices(i) for i in model.parts().values()])
    low, high = points.min(axis=0), points.max(axis=0)
    size = {"width": high[0] - low[0], "height": high[1] - low[1], "length": high[2] - low[2]}
    for key, (lo, hi) in ENVELOPE.items():
        assert lo <= size[key] <= hi * 1.0001, f"{label}: {key} {size[key]:.3f} outside {lo}-{hi}"
    assert abs(low[1]) < BASE_TOLERANCE, f"{label}: base at {low[1]:.4f}"
    assert model.anchor("anchor_spray_head")[2] < model.anchor("anchor_spray_tail")[2], f"{label}: the head is not toward -z"
    return size


def expected_parent(name):
    if name in OWNERS:
        return OWNERS[name]
    return "trunk"


def check_tree(model, label):
    parts = model.parts()
    for name, node in parts.items():
        owner = expected_parent(name)
        parent = model.parent.get(node)
        assert (None if owner is None else PREFIX + owner) == (None if parent is None else model.nodes[parent]["name"]), f"{label}: {name} parent"
    for anchor, owner in ANCHOR_OWNERS.items():
        if anchor in model.index:
            parent = model.nodes[model.parent[model.index[anchor]]]["name"]
            assert parent == PREFIX + owner, f"{label}: {anchor} is under {parent}, not {owner}"
    for anchor in SPRAY + ("anchor_bite",):
        assert anchor in model.index, f"{label}: {anchor} missing"
    for node in model.nodes:
        rotation = node.get("rotation", [0, 0, 0, 1])
        assert np.allclose(rotation, [0, 0, 0, 1], atol=1e-6), f"{label}: {node['name']} is rotated"
    roots = [n["name"] for i, n in enumerate(model.nodes) if i not in model.parent]
    assert roots == [PREFIX + "collar"], f"{label}: roots {roots}"


def pivot_distances(model, node, world=None):
    """Sorted distances from the node pivot to its nearest and its farthest vertices, unchanged by any rigid move of the part."""
    world = model.world if world is None else world
    points = model.vertices(node, world)
    ordered = np.sort(np.linalg.norm(points - world[node][:3, 3], axis=1))
    return ordered[:NEAR_PIVOT], ordered[-NEAR_PIVOT:]


def same_distances(now, then):
    return bool(np.abs(now - then).max() < JOINT_TOLERANCE)


def check_joints(model, rest, label):
    """A pivot keeps its distance to the vertices nearest to it or to those farthest from it (a tip cut or a rim chip moves
    only one of the two), and at rest it sits on its hinge."""
    for name, node in model.parts().items():
        if name in rest.parts():
            (near_now, far_now), (near_then, far_then) = pivot_distances(model, node), pivot_distances(rest, rest.parts()[name])
            assert same_distances(near_now, near_then) or same_distances(far_now, far_then), f"{label}: {name} pivot is off its joint"
    if rest is model:
        for name, hinge in HINGES.items():
            pivot = model.world[model.parts()[name]][:3, 3]
            assert np.abs(pivot - blender_to_gltf(hinge)).max() < JOINT_TOLERANCE, f"{label}: {name} hinge {pivot}"


def segment_triangle_hits(starts, ends, triangles):
    direction = ends - starts
    edge1, edge2 = triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0]
    h = np.cross(direction[:, None, :], edge2[None, :, :])
    a = np.einsum("tk,etk->et", edge1, h)
    safe = np.where(np.abs(a) < 1e-12, np.inf, a)
    s = starts[:, None, :] - triangles[None, :, 0, :]
    u = np.einsum("etk,etk->et", s, h) / safe
    q = np.cross(s, edge1[None, :, :])
    v = np.einsum("ek,etk->et", direction, q) / safe
    t = np.einsum("tk,etk->et", edge2, q) / safe
    m = CROSS_MARGIN
    return int(((u > m) & (v > m) & (u + v < 1 - m) & (t > m) & (t < 1 - m)).sum())


def edges_of(triangles):
    pairs = {}
    for tri in triangles:
        for a, b in ((0, 1), (1, 2), (2, 0)):
            key = tuple(sorted((tuple(np.round(tri[a], 5)), tuple(np.round(tri[b], 5)))))
            pairs[key] = None
    starts = np.array([k[0] for k in pairs])
    ends = np.array([k[1] for k in pairs])
    return starts, ends


def crossings(first, second):
    """Edge to triangle crossings between two meshes, in both directions."""
    total = 0
    for a, b in ((first, second), (second, first)):
        starts, ends = edges_of(a)
        total += segment_triangle_hits(starts, ends, b)
    return total


def scaling(vector):
    return np.diag([*vector, 1.0])


def heap_delta(values):
    """The heap pose in glTF axes: scale about the node origin, then move along Blender y (glTF -z)."""
    scale = scaling([values["heap_x"], values["heap_z"], values["heap_y"]])
    return translation([0.0, 0.0, -values["heap_dy"]]) @ scale


def pose_deltas(model, values):
    """Node transforms of one pose as deltas in glTF axes (pose table in sandwyrm_poses.py)."""
    deltas = {"trunk": translation([0.0, -values["sink"], 0.0]), "heap": heap_delta(values)}
    for index in poses.FRONT_LIFT_PLATES:
        deltas[f"plate_{index:02d}"] = translation([0.0, values["front_lift"], 0.0])
    for name, sign in OPEN_JAW.items():
        deltas[name] = rotation_about("y", sign * values["jaw"])
    deltas["scoop"] = rotation_about("x", -values["scoop"])
    return {name: delta for name, delta in deltas.items() if PREFIX + name in model.index}


def posed_vertices(model, world, names=None):
    parts = model.parts()
    chosen = [n for n in parts if n != "heap" and (names is None or n in names)]
    return np.vstack([model.vertices(parts[n], world) for n in chosen])


def check_pose_heights(model, label):
    for pose, (lo, hi) in VISIBLE_HEIGHT.items():
        world = model.posed(pose_deltas(model, poses.POSES[pose]))
        top = posed_vertices(model, world)[:, 1].max()
        assert lo <= top <= hi, f"{label}: {pose} visible height {top:.3f} outside {lo}-{hi}"
    world = model.posed(pose_deltas(model, poses.POSES["devour"]))
    jaws = posed_vertices(model, world, ("mandible_L", "mandible_R"))
    span = jaws[:, 0].max() - jaws[:, 0].min()
    assert DEVOUR_SPAN[0] <= span <= DEVOUR_SPAN[1], f"{label}: devour span {span:.3f}"
    crest = posed_vertices(model, world)[:, 1].max()
    assert crest >= ENVELOPE["height"][0], f"{label}: devour crest {crest:.3f}"
    return span


def expected_heap_anchor(model, anchor, values):
    pivot = model.world[model.index[PREFIX + "heap"]][:3, 3]
    scale = np.array([values["heap_x"], values["heap_z"], values["heap_y"]])
    return pivot + scale * (model.anchor(anchor) - pivot) + np.array([0.0, 0.0, -values["heap_dy"]])


def check_spray_anchors(model, label):
    """The spray anchors ride the heap, so they stay on the sand (y 0) on its line in every pose; anchor_bite follows the head."""
    for pose, values in poses.POSES.items():
        world = model.posed(pose_deltas(model, values))
        for anchor in SPRAY:
            now = model.anchor(anchor, world)
            assert np.allclose(now, expected_heap_anchor(model, anchor, values), atol=1e-6), f"{label}: {anchor} is off the heap in {pose}"
            assert abs(now[1]) < 1e-6, f"{label}: {anchor} is off the sand in {pose}"
        expected = model.anchor("anchor_bite") - np.array([0.0, values["sink"], 0.0])
        assert np.allclose(model.anchor("anchor_bite", world), expected, atol=1e-6), f"{label}: anchor_bite does not follow the trunk in {pose}"


def sweep_frames():
    """Every pose state a model passes through: rest, the emerge sequence, the jaws opening inside the crater, the plate lift."""
    devour = poses.POSES["devour"]
    frames = [("rest", poses.REST)]
    frames += [(f"emerge {k}/{SWEEP_STEPS}", poses.emerge_frame(k / SWEEP_STEPS)) for k in range(SWEEP_STEPS + 1)]
    frames += [
        (f"jaws {k}/{JAW_STEPS}", dict(devour, jaw=devour["jaw"] * k / JAW_STEPS, scoop=devour["scoop"] * k / JAW_STEPS))
        for k in range(JAW_STEPS + 1)
    ]
    frames += [(f"lift {k}", dict(poses.REST, front_lift=LIFT_STEP * k)) for k in range(1, LIFT_STEPS + 1)]
    return frames


def boxes_meet(first, second):
    low = np.maximum(first.reshape(-1, 3).min(axis=0), second.reshape(-1, 3).min(axis=0))
    high = np.minimum(first.reshape(-1, 3).max(axis=0), second.reshape(-1, 3).max(axis=0))
    return bool((low <= high).all())


def frame_crossings(model, values):
    """Edge to triangle crossings between every pair of parts; the body may slide through the heap only while it is sunk."""
    parts = {name: node for name, node in model.parts().items() if values["sink"] <= 0.0 or name != "heap"}
    world = model.posed(pose_deltas(model, values))
    tris = {name: model.triangles(node, world) for name, node in parts.items()}
    names = sorted(tris)
    counts = {}
    for i, first in enumerate(names):
        for second in names[i + 1 :]:
            if boxes_meet(tris[first], tris[second]):
                hits = crossings(tris[first], tris[second])
                if hits:
                    counts[f"{first}/{second}"] = hits
    return counts


def check_all_pairs(model, label):
    """No two parts cut through each other at rest, along the emerge sequence, with the jaws open or the front plates lifted."""
    for frame, values in sweep_frames():
        counts = frame_crossings(model, values)
        assert not counts, f"{label}: edge crossings at {frame}: {counts}"


def breach_points(model, world):
    """Where the posed body meets the sand plane (glTF y 0): (x, Blender y) of every triangle edge that crosses it."""
    parts = model.parts()
    triangles = np.vstack([model.triangles(parts[n], world) for n in parts if n != "heap"])
    points = []
    for a, b in ((0, 1), (1, 2), (2, 0)):
        start, end = triangles[:, a], triangles[:, b]
        crossing = (start[:, 1] * end[:, 1]) < 0
        t = start[crossing, 1] / (start[crossing, 1] - end[crossing, 1])
        points.append((start[crossing] + (end[crossing] - start[crossing]) * t[:, None])[:, [0, 2]] * [1.0, -1.0])
    return np.vstack(points)


def surface_samples(triangles):
    """Corners, edge midpoints and centre of every triangle."""
    a, b, c = triangles[:, 0], triangles[:, 1], triangles[:, 2]
    return np.vstack([a, b, c, (a + b) / 2, (b + c) / 2, (c + a) / 2, (a + b + c) / 3])


def check_heap_hugs_breach(model, label):
    """In the travelling poses the sand is heaped on the line where the intact body breaches it, and nowhere else.
    The damaged states reuse the same heap, so their lost plates open holes inside that line."""
    heap = model.parts()["heap"]
    for pose in BREACH_POSES:
        world = model.posed(pose_deltas(model, poses.POSES[pose]))
        outline = breach_points(model, world)
        vertices = surface_samples(model.triangles(heap, world))
        ground = vertices[:, [0, 2]] * [1.0, -1.0]
        for point in outline:
            near = np.linalg.norm(ground - point, axis=1) < BREACH_NEAR
            assert near.any() and vertices[near, 1].max() >= BREACH_HEAP_HEIGHT, f"{label}: no heap at the breach line in {pose} near {point}"
        crest = vertices[:, 1] >= 0.8 * vertices[:, 1].max()
        gap = np.linalg.norm(ground[crest][:, None, :] - outline[None, :, :], axis=2).min(axis=1)
        assert gap.max() <= HEAP_PEAK_FAR, f"{label}: the heap crest strays {gap.max():.3f} from the body in {pose}"


def check_vertex_colours(model, label, wear):
    reds, greens = [], []
    for node in model.parts().values():
        colours = model.attribute(node, "COLOR_0")
        reds.append(colours[:, 0])
        greens.append(colours[:, 1])
    red, green = np.concatenate(reds), np.concatenate(greens)
    assert red.max() == 0.0, f"{label}: the wyrm has no TEAM zone but R reaches {red.max()}"
    hide = green[green >= HIDE_THRESHOLD].mean()
    if wear in WEAR_HIDE_MEAN:
        lo, hi = WEAR_HIDE_MEAN[wear]
        assert lo <= hide <= hi, f"{label}: hide wear {hide:.3f} outside {lo}-{hi}"
    return float(hide), float(green.mean())


def contact_streaks(model, label):
    """Low-poly triangles over CONTACT_AREA whose normal-map texels average a Z below CONTACT_BLUE (hidden contact faces)."""
    texture = model.document["materials"][0]["normalTexture"]["index"]
    image = decode_png(image_bytes(model, texture)).astype(np.float64)
    flagged = 0
    for node in model.parts().values():
        for primitive in model.primitives(node):
            points = glb.accessor(model.document, model.binary, primitive["attributes"]["POSITION"]).astype(np.float64)
            uv = glb.accessor(model.document, model.binary, primitive["attributes"]["TEXCOORD_0"]).astype(np.float64)
            order = glb.accessor(model.document, model.binary, primitive["indices"]).ravel().reshape(-1, 3)
            for tri in order:
                a, b, c = points[tri]
                area = 0.5 * np.linalg.norm(np.cross(b - a, c - a))
                if area > CONTACT_AREA:
                    flagged += texel_blue(image, uv[tri]) < CONTACT_BLUE
    return int(flagged)


def texel_blue(image, corners):
    height, width = image.shape[:2]
    mean_blue = []
    for weights in ((1 / 3, 1 / 3, 1 / 3), (0.6, 0.2, 0.2), (0.2, 0.6, 0.2), (0.2, 0.2, 0.6)):
        u, v = (np.array(weights) @ corners)
        mean_blue.append(image[int(np.clip((1 - v) * height, 0, height - 1)), int(np.clip(u * width, 0, width - 1)), 2] / 255.0 * 2 - 1)
    return float(np.mean(mean_blue))


def check_damage_order(models):
    """Plates only disappear."""
    gone = set()
    rest = set(models[0][1].parts())
    for label, model in models:
        parts = set(model.parts())
        assert not gone & parts, f"{label}: {sorted(gone & parts)} reappear"
        gone |= {n for n in rest if n.startswith("plate_")} - parts
    return sorted(gone)


def main(directory):
    models = [(f"wear{wear}", Model(os.path.join(directory, name)), wear) for name, wear in STATES]
    rest = models[0][1]
    hides = []
    for label, model, wear in models:
        tris = check_structure(model, label)
        size = check_envelope(model, label)
        check_tree(model, label)
        check_joints(model, rest, label)
        check_spray_anchors(model, label)
        span = check_pose_heights(model, label) if wear == 100 else None
        check_all_pairs(model, label)
        if wear == 100:
            check_heap_hugs_breach(model, label)
        hide, mean = check_vertex_colours(model, label, wear)
        hides.append(hide)
        streaks = contact_streaks(model, label)
        assert streaks <= MAX_CONTACT_STREAKS, f"{label}: {streaks} low-poly triangles bake a normal tilted past the contact limit"
        print(f"GLB_OK {label} tris={tris} w={size['width']:.3f} l={size['length']:.3f} h={size['height']:.3f} "
              f"hide_wear={hide:.3f} mean_wear={mean:.3f} contact_streaks={streaks}" + (f" devour_span={span:.3f}" if span else ""))
    assert all(b > a + 0.015 for a, b in zip(hides, hides[1:])), f"hide wear does not rise by state: {hides}"
    lost = check_damage_order([(label, model) for label, model, _ in models])
    print("DAMAGE_ORDER_OK lost parts by the carcass " + " ".join(lost))
    print("SANDWYRM_GLB_CHECK_PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
