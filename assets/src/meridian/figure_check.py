#!/usr/bin/env python3
"""Checks on the committed infantry GLBs and their clips (plain Python with numpy, no Blender).

nix-shell -p python3Packages.numpy --run "python3 assets/src/meridian/figure_check.py public/models/meridian/units [model key ...]"
Model keys: the Meridian ids (default all) or `tessarine/<name>` (figure_data.model_for).

Per model and state: GLB contract (one material, three 128 px maps, COLOR_0 R/G only, no animation, skin or morph
target, triangle cap, class envelope, soles on z 0, +Y forward), node tree, pivots on the joints through every state,
parts present per state, vertex wear bands with the TEAM zone at least 0.10 lower, TEAM islands. Per model: the cumulative
damage tables, the walk clip (loop closes, mirror and antiperiodic channels, feet on the ground and inside their tile
by forward kinematics, limb pivots on real joints) and the fire clip (kick or dip along the node axis in every wear state, within 1 degree).
Prints CHECK_PASS and exits 0, or one FAIL line per problem and exits 1.
glTF axes: x width, y up, -z forward; the source space is x width, y forward, z up.
"""

import json
import math
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
sys.path.insert(0, HERE)
import figure_clip as clip
import figure_data as data
from compare_glb import accessor, node_matrix, read_glb, world_matrices

TOLERANCE = 0.001
AXIS_TOLERANCE_DEG = 1.0
TRI_CAP = 1000
MAP_SIZE = 128
ATTRIBUTES = {"POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"}
ENVELOPE = {"width": (0.35, 0.45), "length": (0.45, 0.60), "height": (0.85, 0.95)}
LOWER_SLACK = 0.95
MAX_TEAM_ISLANDS = 3
FOOT_CLEARANCE = 0.06
FOOT_REACH = (0.25, 0.32)
WALK_WEAR = (100, 60, 25)


def to_source(points):
    points = np.atleast_2d(points)
    return np.c_[points[:, 0], -points[:, 2], points[:, 1]]


class Glb:
    def __init__(self, path, model):
        self.path, self.model = path, model
        self.document, self.binary = read_glb(path)
        self.nodes = self.document["nodes"]
        self.world = world_matrices(self.document)
        self.index = {node["name"]: i for i, node in enumerate(self.nodes)}
        self.parent = {child: i for i, node in enumerate(self.nodes) for child in node.get("children", [])}
        self.prefix = model["prefix"] + "_"

    def parts(self):
        return {n["name"].removeprefix(self.prefix): i for i, n in enumerate(self.nodes) if "mesh" in n}

    def primitives(self, node):
        return self.document["meshes"][self.nodes[node]["mesh"]]["primitives"]

    def local_vertices(self, node):
        return np.vstack([accessor(self.document, self.binary, p["attributes"]["POSITION"]).astype(np.float64) for p in self.primitives(node)])

    def world_vertices(self, node):
        local = self.local_vertices(node)
        return to_source((np.c_[local, np.ones(len(local))] @ self.world[node].T)[:, :3])

    def origin(self, node):
        return to_source(self.world[node][:3, 3])[0]

    def colours(self, node):
        rows = []
        for p in self.primitives(node):
            spec = self.document["accessors"][p["attributes"]["COLOR_0"]]
            scale = {5123: 65535.0, 5121: 255.0}.get(spec["componentType"], 1.0) if spec.get("normalized") else 1.0
            rows.append(accessor(self.document, self.binary, p["attributes"]["COLOR_0"]).astype(np.float64)[:, :3] / scale)
        return np.vstack(rows)

    def triangles(self, node):
        tris = []
        offset = 0
        for p in self.primitives(node):
            count = self.document["accessors"][p["attributes"]["POSITION"]]["count"]
            index = accessor(self.document, self.binary, p["indices"]).astype(np.int64).reshape(-1, 3)
            tris.append(index + offset)
            offset += count
        return np.vstack(tris)

    def image_size(self, image):
        view = self.document["bufferViews"][image["bufferView"]]
        start = view.get("byteOffset", 0)
        return struct.unpack(">II", self.binary[start + 16 : start + 24])


def contract_problems(glb, wear, label):
    doc, problems = glb.document, []
    if len(doc.get("materials", [])) != 1:
        problems.append(f"{label}: expected one material")
    sizes = {glb.image_size(image) for image in doc.get("images", [])}
    if len(doc.get("images", [])) != 3 or sizes != {(MAP_SIZE, MAP_SIZE)}:
        problems.append(f"{label}: expected three {MAP_SIZE} px maps, got {len(doc.get('images', []))} {sizes}")
    for key in ("animations", "skins"):
        if doc.get(key):
            problems.append(f"{label}: GLB carries {key}")
    tris = 0
    for node in glb.parts().values():
        for p in glb.primitives(node):
            if set(p["attributes"]) != ATTRIBUTES:
                problems.append(f"{label}: attributes {sorted(p['attributes'])}")
            if p.get("targets"):
                problems.append(f"{label}: morph targets present")
        tris += len(glb.triangles(node))
    if tris > TRI_CAP:
        problems.append(f"{label}: {tris} triangles over {TRI_CAP}")
    return problems


def envelope_problems(glb, label):
    points = np.vstack([glb.world_vertices(node) for node in glb.parts().values()])
    size = points.max(axis=0) - points.min(axis=0)
    problems = []
    for axis, key in zip(range(3), ("width", "length", "height")):
        lo, hi = ENVELOPE[key]
        if size[axis] < lo * LOWER_SLACK or size[axis] > hi * 1.0001:
            problems.append(f"{label}: {key} {size[axis]:.3f} outside {lo}-{hi}")
    if abs(points[:, 2].min()) > 0.005:
        problems.append(f"{label}: soles at z {points[:, 2].min():.4f}")
    return problems


def tree_problems(glb, wear, label):
    model, problems = glb.model, []
    present = {name for name in model["parent"] if data.part_present(model, name, wear)}
    parts = glb.parts()
    if set(parts) != present:
        problems.append(f"{label}: parts {sorted(set(parts) ^ present)} differ from the state table")
    for name, node in parts.items():
        owner = model["parent"][name]
        actual = glb.nodes[glb.parent[node]]["name"].removeprefix(glb.prefix) if node in glb.parent else None
        if actual != owner:
            problems.append(f"{label}: {name} parent {actual}, expected {owner}")
    for anchor, owner in model["anchor_owner"].items():
        if anchor not in glb.index:
            continue
        if owner not in parts:
            problems.append(f"{label}: {anchor} belongs to the gone part {owner}")
        elif glb.parent.get(glb.index[anchor]) != parts[owner]:
            problems.append(f"{label}: {anchor} is not a child of {owner}")
    if "anchor_muzzle" not in glb.index:
        problems.append(f"{label}: no anchor_muzzle")
    return problems


def pivot_stats(glb, node):
    distances = np.linalg.norm(glb.world_vertices(node) - glb.origin(node), axis=1)
    return distances.min(), distances.max()


def stats_drift(stats, rest, worn):
    """How far the pivot-to-surface distances moved off wear 100; a worn part's distances may only shrink."""
    if worn:
        return max(stats[0] - rest[0], stats[1] - rest[1], 0.0)
    return np.abs(stats - rest).max()


def pivot_problems(glb, rest, wear, label):
    problems, joints = [], glb.model["joints"]
    for name, node in glb.parts().items():
        if name in joints and wear == 100 and np.abs(glb.origin(node) - joints[name]).max() > TOLERANCE:
            problems.append(f"{label}: {name} pivot {glb.origin(node).round(4)} is off its joint {joints[name]}")
        points = glb.world_vertices(node)
        if (glb.origin(node) < points.min(axis=0) - 0.02).any() or (glb.origin(node) > points.max(axis=0) + 0.02).any():
            problems.append(f"{label}: {name} pivot lies outside its part")
        if name in rest:
            drift = stats_drift(np.array(pivot_stats(glb, node)), np.array(rest[name]), name in glb.model["worn"])
            if drift > TOLERANCE:
                problems.append(f"{label}: {name} pivot moved {drift:.4f} off its joint relative to wear 100")
    return problems


def wear_problems(glb, wear, label):
    rgb = np.vstack([glb.colours(node) for node in glb.parts().values()])
    team = rgb[:, 0] > 0.5
    problems = []
    if np.abs(rgb[:, 2]).max() > 1e-3:
        problems.append(f"{label}: COLOR_0 blue is not 0")
    lo, hi = data.BANDS[wear]
    mean_other = rgb[~team, 1].mean()
    mean_team = rgb[team, 1].mean() if team.any() else mean_other
    if not lo <= mean_other <= hi:
        problems.append(f"{label}: wear mean {mean_other:.3f} outside {lo}-{hi}")
    if mean_other - mean_team < data.TEAM_DROP_MIN:
        problems.append(f"{label}: TEAM wear gap {mean_other - mean_team:.3f} under {data.TEAM_DROP_MIN}")
    print(f"WEAR {label} non-TEAM {mean_other:.3f} TEAM {mean_team:.3f} gap {mean_other - mean_team:.3f}")
    return problems


def team_islands(glb):
    parent = {}

    def find(a):
        while parent.setdefault(a, a) != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for node in glb.parts().values():
        world, rgb, tris = glb.world_vertices(node), glb.colours(node), glb.triangles(node)
        keys = [tuple(np.round(p, 3)) for p in world]
        for tri in tris:
            if all(rgb[i, 0] > 0.5 for i in tri):
                a = find(keys[tri[0]])
                for i in tri[1:]:
                    parent[find(keys[i])] = a
    return len({find(k) for k in parent})


def state_problems(directory, model):
    problems, rest = [], {}
    for wear in data.STATE_ORDER:
        label = f"{model['id']}{data.STATE_FILES[wear] or ' (wear 100)'}"
        glb = Glb(os.path.join(directory, model["id"] + data.STATE_FILES[wear] + ".glb"), model)
        problems += contract_problems(glb, wear, label) + envelope_problems(glb, label) + tree_problems(glb, wear, label)
        problems += pivot_problems(glb, rest, wear, label) + wear_problems(glb, wear, label)
        if wear == 100:
            rest = {name: pivot_stats(glb, node) for name, node in glb.parts().items()}
            islands = team_islands(glb)
            print(f"TEAM_ISLANDS {label} {islands}")
            problems += [f"{label}: {islands} TEAM islands"] if islands > MAX_TEAM_ISLANDS else []
    return problems


def series_problems(label, series):
    problems = []
    for earlier, later in zip(series, series[1:]):
        for a, b in zip(earlier, later):
            if abs(b) < abs(a) or a * b < 0:
                problems.append(f"{label}: {earlier} -> {later} shrinks or flips")
    return problems


def damage_problems(model):
    problems = []
    for name, states in model["damage"].items():
        if 100 in states:
            problems.append(f"{model['id']} {name}: wear 100 is the rest pose")
        carried, cumulative = (0, 0, 0, data.NO_SHIFT), []
        for wear in data.STATE_ORDER:
            carried = states.get(wear, carried)
            cumulative.append((*carried[:3], *carried[3]))
        problems += series_problems(f"{model['id']} {name}", cumulative)
    for name, wears in model["gone"].items():
        if wears != {w for w in data.STATE_ORDER if w <= max(wears)}:
            problems.append(f"{model['id']} {name}: a lost part must stay lost ({sorted(wears)})")
    return problems


def quaternion_angle(q):
    return math.degrees(2 * math.atan2(q[0], q[3]))


def channel_problems(label, table, frames):
    problems = []
    for name, rows in table["rotation"].items():
        angles = [quaternion_angle(q) for q in rows]
        if len(rows) != frames or any(abs(math.hypot(*q) - 1) > 1e-5 or abs(q[1]) + abs(q[2]) > 1e-9 for q in rows):
            problems.append(f"{label}: {name} rotation is not {frames} unit X rotations")
            continue
        steps = [abs(angles[(k + 1) % frames] - angles[k]) for k in range(frames)]
        if steps[-1] > max(steps[:-1]) * 1.0001:
            problems.append(f"{label}: {name} jumps at the loop point")
        if any(abs(angles[(k + frames // 2) % frames] + angles[k]) > 1e-3 for k in range(frames)):
            problems.append(f"{label}: {name} is not antiperiodic over half a cycle")
    for name, rows in table["translation"].items():
        if any(np.abs(np.array(rows[(k + frames // 2) % frames]) - rows[k]).max() > 1e-6 for k in range(frames)):
            problems.append(f"{label}: {name} translation is not periodic over half a cycle")
    return problems


def pose_matrix(glb, node, rotation, translation):
    local = node_matrix(glb.nodes[node])
    delta = np.eye(4)
    x, y, z, w = rotation
    delta[:3, :3] = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    local[:3, 3] += local[:3, :3] @ translation
    return local @ delta


def posed_world(glb, node, frame_pose):
    chain = [node]
    while chain[-1] in glb.parent:
        chain.append(glb.parent[chain[-1]])
    matrix = np.eye(4)
    for index in reversed(chain):
        rotation, translation = frame_pose.get(index, ([0, 0, 0, 1], [0, 0, 0]))
        matrix = matrix @ pose_matrix(glb, index, rotation, translation)
    return matrix


def walk_pose(glb, document, frame):
    pose = {}
    for name, rows in document["walk"]["rotation"].items():
        pose[glb.index[name]] = (rows[frame], [0, 0, 0])
    for name, rows in document["walk"]["translation"].items():
        rotation, _ = pose.get(glb.index[name], ([0, 0, 0, 1], None))
        pose[glb.index[name]] = (rotation, rows[frame])
    return pose


def foot_problems(glb, document, label):
    problems, legs = [], [glb.parts()[n] for n in ("leg_L", "leg_R")]
    for frame in range(document["walk"]["frames"]):
        pose = walk_pose(glb, document, frame)
        lowest = []
        for node in legs:
            local = glb.local_vertices(node)
            world = to_source((np.c_[local, np.ones(len(local))] @ posed_world(glb, node, pose).T)[:, :3])
            lowest.append(world[:, 2].min())
            if np.abs(world[:, 0]).max() > FOOT_REACH[0] or np.abs(world[:, 1]).max() > FOOT_REACH[1]:
                problems.append(f"{label}: frame {frame} a foot leaves its tile bounds")
        if abs(min(lowest)) > 0.002 or max(lowest) > FOOT_CLEARANCE:
            problems.append(f"{label}: frame {frame} feet at z {lowest[0]:.4f}, {lowest[1]:.4f}")
    return problems


def clip_problems(directory, model):
    path = os.path.join(directory, model["id"] + "-anim.json")
    document, label = json.load(open(path)), f"{model['id']} clip"
    glb = Glb(os.path.join(directory, model["id"] + ".glb"), model)
    walk, problems = document["walk"], []
    if document["format"] != "sandsworn-figure-clip/1" or walk["frames"] != data.FRAME_COUNT or walk["valid_wear"] != list(WALK_WEAR):
        problems.append(f"{label}: header does not match the contract")
    if abs(walk["cycle_distance"] - clip.cycle_distance(model)) > 1e-6:
        problems.append(f"{label}: cycle_distance {walk['cycle_distance']}")
    for table in (walk, document["fire"]):
        missing = [n for section in ("rotation", "translation") for n in table[section] if n not in glb.index]
        problems += [f"{label}: node {n} is not in the GLB" for n in missing]
    problems += channel_problems(label, walk, data.FRAME_COUNT) + foot_problems(glb, document, label)
    problems += fire_problems(directory, document, model, label)
    for wear in WALK_WEAR[1:]:
        other = Glb(os.path.join(directory, model["id"] + data.STATE_FILES[wear] + ".glb"), model)
        problems += [f"{label}: wear {wear} lacks node {n}" for n in walk["rotation"] if n not in other.index]
    print(f"CLIP {label} frames {walk['frames']} cycle_distance {walk['cycle_distance']}")
    return problems


def fire_node_key(model):
    return f"{model['prefix']}_{next(iter(model['fire']))}"


def fires_along_barrel(model):
    return next(iter(model["fire"])) == "rifle"


def front_normal(glb, node):
    """Area-weighted mean normal of the triangles that face the front (the shield face, TEAM panel and rim cap)."""
    points, tris = glb.world_vertices(node), glb.triangles(node)
    corner = points[tris]
    cross = np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0])
    facing = cross[:, 1] > 0.9 * np.linalg.norm(cross, axis=1)
    return cross[facing].sum(axis=0)


def reference_axis(glb, model, node):
    """World direction (source space) that a fire move must follow: the barrel for the rifle, the shield face normal."""
    if fires_along_barrel(model):
        axis = glb.origin(glb.index["anchor_muzzle"]) - glb.origin(node)
    else:
        axis = front_normal(glb, node)
    return axis / np.linalg.norm(axis)


def node_forward(glb, node):
    """The node's local +Y (glTF local -Z) in source space."""
    column = -glb.world[node][:3, :3][:, 2]
    return to_source(column)[0] / np.linalg.norm(column)


def axis_problems(glb, model, label):
    node = glb.index[fire_node_key(model)]
    dot = float(np.dot(reference_axis(glb, model, node), node_forward(glb, node)))
    angle = math.degrees(math.acos(min(1.0, dot)))
    print(f"FIRE_AXIS {label} {angle:.3f} deg")
    target = "barrel" if fires_along_barrel(model) else "shield plane"
    return [f"{label}: fire node axis is {angle:.2f} deg off the {target}"] if angle > AXIS_TOLERANCE_DEG else []


def fire_problems(directory, document, model, label):
    problems, fire = [], document["fire"]["translation"]
    key = fire_node_key(model)
    expected = np.array(clip.to_gltf(next(iter(model["fire"].values()))[1]))
    if key not in fire or np.abs(np.array(fire[key]) - expected).max() > 1e-6:
        problems.append(f"{label}: fire move {fire.get(key)} is not {expected.tolist()} (glTF, node axes)")
    for wear in data.STATE_ORDER:
        state = f"{label} wear {wear}"
        glb = Glb(os.path.join(directory, model["id"] + data.STATE_FILES[wear] + ".glb"), model)
        if glb.nodes[glb.parent.get(glb.index["anchor_muzzle"])]["name"] != key:
            problems.append(f"{state}: anchor_muzzle is not under {key}")
        problems += axis_problems(glb, model, state)
    return problems


def requested_keys(directory):
    """The keys on the command line, else every Meridian model; a folder without the Meridian GLBs needs keys."""
    if sys.argv[2:]:
        return sys.argv[2:]
    if not all(os.path.exists(os.path.join(directory, model["id"] + ".glb")) for model in data.MODELS.values()):
        sys.exit(f"USAGE: figure_check.py {directory} <model key ...>  (no Meridian models in that folder; use a key such as tessarine/infantry)")
    return list(data.MODELS)


def main():
    directory = sys.argv[1]
    problems = []
    for model in (data.model_for(key) for key in requested_keys(directory)):
        problems += damage_problems(model) + state_problems(directory, model) + clip_problems(directory, model)
    for line in problems:
        print("FAIL", line)
    print("CHECK_PASS" if not problems else f"CHECK_FAIL {len(problems)}")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
