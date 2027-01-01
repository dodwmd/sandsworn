#!/usr/bin/env python3
"""Checks on the four exported slab-works GLBs, in plain Python with numpy (no Blender).

nix-shell -p 'python3.withPackages (p: [p.numpy])' --run "python3 -I assets/src/meridian/slab_works_check.py public/models/meridian/structures"

Per GLB: one material, COLOR_0 only, three 512 px maps, triangle cap, the 3.0 x 2.0 x 1.6 box (never over on X or Y, at most
5% under; the wreck is a ruin at about half height), base at z 0, gate bay south and stack east, node tree (door on the frame,
carriage on the rail, vents on their panel), anchors under their host part and on its geometry, pivots on their joints (a rigid
part keeps its pivot distance to every vertex, a reshaped part keeps the pivot on it), the door and carriage node transforms equal
to the damage table, vertex wear (G) in each state's band with the TEAM zone at least 0.10 lower, at most 3 TEAM islands in every state (the gate jamb pair counts as one).
No ray of the swept parallel views (5 to 45 degrees) or the RTS perspective camera sees the inside of the model (slab_works_seal), and the door (0.3 tile) and the gantry carriage
(0.4 tile) have room for their full travel in every state (slab_works_travel). Across the GLBs: the damage table only grows, parts only disappear, wall tops only fall.
Prints CHECK_PASS and exits 0, or one FAIL line per problem and exits 1. glTF axes: x width, y up, -z forward; sources use
x width, y forward, z up, so points are converted first.
"""

import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
sys.path.insert(0, HERE)
import lifter_wear as wearing
import slab_works_seal as seal
import slab_works_states as states
import slab_works_travel as travel
from compare_glb import accessor, read_glb, world_matrices

FILES = {100: "slab-works.glb", 60: "slab-works-wear60.glb", 25: "slab-works-wear25.glb", 0: "slab-works-wreck.glb"}
PREFIX = "slab_works_"
ATTRIBUTES = {"POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"}
TRI_CAP = 3500
MAP_SIZE = 512
BOX = {"x": 3.0, "y": 2.0, "z": 1.6}
OVER, UNDER_SHARE = 0.002, 0.05
RUIN_HEIGHT = (0.40, 0.65)
TOLERANCE = 0.001
MAX_ISLANDS = 3
JAMB_PAIR = ("gate_frame",)
RESHAPED = ("roof_", "walls", "gate_frame", "stack", "buttress_")
SPAWNED = ("rubble_",)
REACH = {"anchor_gate_dust": 0.12, "anchor_stack_dust": 0.03, "anchor_gantry_hook": 0.03, "smoke_hall": 0.30, "smoke_break": 0.30, "smoke_roof": 0.30}
SAMPLE_SPACING = 0.03
JOINT_AXES = {"gantry_rail": (1, 0, 0)}


def to_blender(points):
    return np.c_[points[:, 0], -points[:, 2], points[:, 1]]


class Model:
    def __init__(self, path, wear, prefix=PREFIX):
        self.wear, self.prefix = wear, prefix
        self.doc, self.bin = read_glb(path)
        self.matrices = world_matrices(self.doc)
        self.index = {node["name"]: i for i, node in enumerate(self.doc["nodes"])}
        self.parent = {child: i for i, node in enumerate(self.doc["nodes"]) for child in node.get("children", [])}
        self.parts = {name.removeprefix(prefix): i for name, i in self.index.items() if "mesh" in self.doc["nodes"][i]}

    def corner_data(self, node):
        """World vertices (source axes) and COLOR_0 of the part, one row per distinct glTF vertex."""
        prims = self.doc["meshes"][self.doc["nodes"][node]["mesh"]]["primitives"]
        pos = np.vstack([accessor(self.doc, self.bin, p["attributes"]["POSITION"]).astype(np.float64) for p in prims])
        col = np.vstack([self.colour(p) for p in prims])
        return to_blender((np.c_[pos, np.ones(len(pos))] @ self.matrices[node].T)[:, :3]), col

    def colour(self, primitive):
        index = primitive["attributes"]["COLOR_0"]
        values = accessor(self.doc, self.bin, index).astype(np.float64)
        if self.doc["accessors"][index].get("normalized"):
            values = values / np.iinfo(accessor(self.doc, self.bin, index).dtype).max
        return values

    def triangles_by_part(self):
        """Each part's triangles as a (count, 3, 3) array of world points in source axes, in glTF winding."""
        out = {}
        for name, node in self.parts.items():
            points = self.corner_data(node)[0]
            prims = self.doc["meshes"][self.doc["nodes"][node]["mesh"]]["primitives"]
            out[name] = np.concatenate([points[accessor(self.doc, self.bin, p["indices"]).ravel().reshape(-1, 3)] for p in prims])
        return out

    def world_triangles(self):
        return np.concatenate(list(self.triangles_by_part().values()))

    def local_verts(self, name):
        """The part's vertices around its node origin, in source axes."""
        prims = self.doc["meshes"][self.doc["nodes"][self.parts[name]]["mesh"]]["primitives"]
        return to_blender(np.vstack([accessor(self.doc, self.bin, p["attributes"]["POSITION"]).astype(np.float64) for p in prims]))

    def source_matrix(self, name):
        """World matrix of the part's node, in source axes (maps local source points to world source points)."""
        convert = np.array([[1.0, 0, 0, 0], [0, 0, -1.0, 0], [0, 1.0, 0, 0], [0, 0, 0, 1.0]])
        return convert @ self.matrices[self.parts[name]] @ np.linalg.inv(convert)

    def verts(self, name):
        return self.corner_data(self.parts[name])[0]

    def all_verts(self):
        return np.vstack([self.verts(n) for n in self.parts])

    def pivot(self, name):
        return to_blender(self.matrices[self.parts[name]][:3, 3][None, :])[0]

    def triangles(self):
        return sum(self.doc["accessors"][p["indices"]]["count"] // 3 for m in self.doc["meshes"] for p in m["primitives"])

    def parent_name(self, name):
        parent = self.parent.get(self.index[name])
        return None if parent is None else self.doc["nodes"][parent]["name"]


def png_size(model, image):
    view = model.doc["bufferViews"][image["bufferView"]]
    return struct.unpack_from(">II", model.bin, view.get("byteOffset", 0) + 16)


def check_contract(model):
    doc, problems = model.doc, []
    if len(doc["materials"]) != 1:
        problems.append("not exactly one material")
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            if set(prim["attributes"]) != ATTRIBUTES:
                problems.append(f"{mesh['name']}: attributes {sorted(prim['attributes'])}")
    sizes = [png_size(model, image) for image in doc["images"]]
    if len(sizes) != 3 or set(sizes) != {(MAP_SIZE, MAP_SIZE)}:
        problems.append(f"maps are {sizes}")
    if model.triangles() > TRI_CAP:
        problems.append(f"{model.triangles()} triangles over {TRI_CAP}")
    return problems


def check_box(model, box=BOX):
    pts = model.all_verts()
    size = dict(zip("xyz", pts.max(axis=0) - pts.min(axis=0)))
    problems = []
    for axis, target in box.items():
        low, high = (target * RUIN_HEIGHT[0], target * RUIN_HEIGHT[1]) if axis == "z" and model.wear == 0 else (target * (1 - UNDER_SHARE), target + OVER)
        if not low <= size[axis] <= high:
            problems.append(f"{axis} {size[axis]:.3f} outside {low:.3f}..{high:.3f}")
    if abs(pts[:, 2].min()) > TOLERANCE:
        problems.append(f"base at z {pts[:, 2].min():.4f}")
    return problems, size


def check_orientation(model):
    problems = []
    if model.verts("gate_frame")[:, 1].mean() >= 0:
        problems.append("gate frame is not on the -Y (south) face")
    if model.pivot("stack")[0] <= 0.3:
        problems.append("stack is not on the +X (east) end")
    return problems


def check_tree(model):
    problems = []
    for name in model.parts:
        expected = states.PARENT.get(name)
        expected = expected if expected in model.parts else None
        got = model.parent_name(PREFIX + name)
        if got != (PREFIX + expected if expected else None):
            problems.append(f"{name}: parent {got}, expected {expected}")
    for anchor, host in states.ANCHOR_HOSTS.items():
        if anchor in model.index and model.parent_name(anchor) != PREFIX + host:
            problems.append(f"{anchor}: parent {model.parent_name(anchor)}, expected {PREFIX + host}")
    return problems


def check_anchors(model):
    problems = []
    for anchor, reach in REACH.items():
        if anchor not in model.index:
            continue
        host = states.ANCHOR_HOSTS[anchor]
        if host not in model.parts:
            problems.append(f"{anchor}: host {host} is gone")
            continue
        point = to_blender(model.matrices[model.index[anchor]][:3, 3][None, :])[0]
        near = np.linalg.norm(model.verts(host) - point, axis=1).min()
        low, high = model.verts(host).min(axis=0) - reach, model.verts(host).max(axis=0) + reach
        if np.any(point < low) or np.any(point > high):
            problems.append(f"{anchor}: {near:.3f} from the vertices of {host}, outside its box by more than {reach}")
    expected = {"smoke_hall": model.wear in (25, 0), "smoke_break": model.wear in (25, 0), "smoke_roof": model.wear == 25}
    for anchor, wanted in expected.items():
        if (anchor in model.index) != wanted:
            problems.append(f"{anchor}: present={anchor in model.index}, expected {wanted}")
    return problems


def distances(points, pivot):
    return np.sort(np.linalg.norm(np.unique(np.round(points, 4), axis=0) - pivot, axis=1))


def check_pivots(model, rest):
    problems = []
    for name in model.parts:
        pivot, points = model.pivot(name), model.verts(name)
        if name.startswith(SPAWNED):
            continue
        if name.startswith(RESHAPED) or name not in rest.parts:
            low, high = points.min(axis=0) - TOLERANCE, points.max(axis=0) + TOLERANCE
            if np.any(pivot < low) or np.any(pivot > high):
                problems.append(f"{name}: pivot outside the part")
            continue
        now, then = distances(points, pivot), distances(rest.verts(name), rest.pivot(name))
        if any(np.abs(then - d).min() > TOLERANCE for d in now):
            problems.append(f"{name}: pivot is off its joint")
    return problems


def check_rest_joints(rest):
    """Wear 100: the pivot sits on the part's real joint."""
    problems = []
    for name, node in rest.parts.items():
        pivot, points = rest.pivot(name), rest.verts(name)
        low, high = points.min(axis=0), points.max(axis=0)
        if name == "gate_door" and np.abs(pivot - (low + high) / 2).max() > 2 * TOLERANCE:
            problems.append("gate_door: pivot is not the door centre")
        if name.startswith("roof_") and not (abs(pivot[1] - low[1]) < TOLERANCE and abs(pivot[2] - high[2]) < TOLERANCE):
            problems.append(f"{name}: hinge is not on the south top edge")
        if name in ("stack", "gate_frame") and abs(pivot[2] - low[2]) > TOLERANCE:
            problems.append(f"{name}: pivot is not at the base")
        if name == "gantry_rail" and not (abs(pivot[2] - high[2]) < TOLERANCE and abs(pivot[1] - high[1]) < 0.15):
            problems.append("gantry_rail: pivot is not at the north end of the rail top")
    return problems


def rotation(axis, point, degrees):
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    a = np.radians(degrees)
    k = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    matrix = np.eye(4)
    matrix[:3, :3] = np.eye(3) + np.sin(a) * k + (1 - np.cos(a)) * k @ k
    matrix[:3, 3] = point - matrix[:3, :3] @ point
    return matrix


def own_matrix(rest, name, wear):
    state = states.STATE[wear]
    matrix = rotation(JOINT_AXES.get(name, (0, 0, 1)), rest.pivot(name), state.get("hinge", {}).get(name, 0.0))
    matrix[:3, 3] += state.get("shift", {}).get(name, (0.0, 0.0, 0.0))
    return matrix


def check_node_damage(model, rest):
    """The door and the carriage keep rest geometry; their world pose is the cumulative damage table, parents included."""
    problems = []
    for name in states.NODE_PARTS:
        if name not in model.parts:
            continue
        chain, current = [], name
        while current in states.PARENT:
            chain.append(current)
            current = states.PARENT[current]
        matrix = own_matrix(rest, current, model.wear) if current in rest.parts else np.eye(4)
        for link in reversed(chain):
            matrix = matrix @ own_matrix(rest, link, model.wear)
        expected = (np.c_[rest.verts(name), np.ones(len(rest.verts(name)))] @ matrix.T)[:, :3]
        actual = model.verts(name)
        gaps = np.array([np.linalg.norm(actual - point, axis=1).min() for point in expected])
        if gaps.max() > TOLERANCE:
            problems.append(f"{name}: node transform is {gaps.max():.4f} off the damage table")
    return problems


def check_wear(model):
    colours = np.vstack([model.corner_data(i)[1] for i in model.parts.values()])
    team = colours[:, 0] > 0.5
    plain, marked = colours[~team, 1], colours[team, 1]
    low, high = wearing.BANDS[model.wear]
    drop = plain.mean() - marked.mean()
    print(f"WEAR_G wear={model.wear} non_team mean={plain.mean():.3f} team mean={marked.mean():.3f} drop={drop:.3f}")
    problems = []
    if not low <= plain.mean() <= high:
        problems.append(f"non-TEAM G mean {plain.mean():.3f} outside {(low, high)}")
    if drop < wearing.TEAM_DROP_MIN:
        problems.append(f"TEAM G is only {drop:.3f} below the rest, need {wearing.TEAM_DROP_MIN}")
    return problems, plain.mean()


def team_islands(model):
    """Connected components of TEAM triangles (shared corner positions); the two gate jambs count as one island."""
    parent = {}

    def find(key):
        while parent.setdefault(key, key) != key:
            parent[key] = parent[parent[key]]
            key = parent[key]
        return key

    for name, node in model.parts.items():
        prim = model.doc["meshes"][model.doc["nodes"][node]["mesh"]]["primitives"][0]
        points, colours = model.corner_data(node)
        order = accessor(model.doc, model.bin, prim["indices"]).ravel().reshape(-1, 3)
        for tri in order:
            if np.all(colours[tri, 0] > 0.5):
                keys = [tuple(np.round(points[i], 3)) for i in tri]
                keys += [JAMB_PAIR] if name == "gate_frame" else []
                for other in keys[1:]:
                    parent[find(other)] = find(keys[0])
    return len({find(key) for key in list(parent)})


def check_parts_and_walls(models):
    problems = []
    gone = set()
    heights = []
    rest = models[100]
    for wear in states.ORDER:
        model = models[wear]
        back = [n for n in gone if n in model.parts]
        problems += [f"wear {wear}: {n} comes back" for n in back]
        gone |= {n for n in rest.parts if n not in model.parts}
        heights.append((wear, model.verts("walls")[:, 2].max()))
    problems += [f"wall tops rise {a[0]}->{b[0]}" for a, b in zip(heights, heights[1:]) if b[1] > a[1] + TOLERANCE]
    return problems


def main(folder):
    problems = [f"STATE table: {p}" for p in states.regressions() + states.dead_entries()]
    models = {w: Model(os.path.join(folder, f), w) for w, f in FILES.items()}
    rest, means = models[100], []
    problems += [f"wear 100: {p}" for p in check_rest_joints(rest)]
    for wear, model in models.items():
        found = check_contract(model) + check_orientation(model) + check_tree(model) + check_anchors(model)
        found += check_pivots(model, rest) + check_node_damage(model, rest)
        box, size = check_box(model)
        wear_problems, mean = check_wear(model)
        islands = team_islands(model)
        found += seal.seal_problems(model.world_triangles()) + travel.travel_problems(model)
        found += box + wear_problems + ([f"{islands} TEAM islands, at most {MAX_ISLANDS}"] if islands > MAX_ISLANDS else [])
        means.append(mean)
        problems += [f"wear {wear}: {p}" for p in found]
        print(f"MODEL wear={wear} parts={len(model.parts)} tris={model.triangles()} size={size['x']:.3f}x{size['y']:.3f}x{size['z']:.3f} team_islands={islands}")
    problems += check_parts_and_walls(models)
    if means != sorted(means):
        problems.append(f"G does not rise with damage: {means}")
    print("\n".join("FAIL " + p for p in problems) or "CHECK_PASS")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "public/models/meridian/structures"))
