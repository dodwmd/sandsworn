#!/usr/bin/env python3
"""Checks on the four exported factory GLBs, in plain Python with numpy (no Blender).

nix-shell -p 'python3.withPackages (p: [p.numpy])' --run "python3 -I assets/src/meridian/factory_check.py public/models/meridian/structures"

Per GLB (the GLB reading, contract, box, wear and TEAM island checks are slab_works_check's): one material, COLOR_0 only,
three 512 px maps, triangle cap, the 3.0 x 2.0 x 1.5 box (never over on X or Y, at most 5% under; the wreck is a ruin at about
half height), base at z 0, gate bay south and chimney east, node tree (each door leaf on the gate frame or on its outer leaf,
crane on the runway, runway on the frame, frame on the middle roof section, vents and chimney on their roof section), anchors
under their host part and on its geometry, pivots on their joints (a rigid part keeps its pivot distance to every vertex, a
reshaped part keeps the pivot on it), the door and crane node transforms equal to the damage table, vertex wear (G) in each
state's band with the TEAM zone at least 0.10 lower, at most 3 TEAM islands in every state (the gate jamb pair counts as one).
No ray from the RTS camera sees the inside of the model, at rest or with the door open and the crane run out (factory_seal),
and the door leaves (0.34 and 0.62 tile, sideways) and the crane (0.5 tile) have room for their full travel in every state
(factory_travel). Every roof section sits on its wall tops and meets its neighbour at the same height in every state (factory_roofs),
and the closed door lets no ray through the gate at up to 60 degrees off its normal, either side (factory_gate). Across the GLBs: the damage table only grows, parts only disappear, wall tops only fall.
Prints CHECK_PASS and exits 0, or one FAIL line per problem and exits 1. glTF axes: x width, y up, -z forward; sources use
x width, y forward, z up, so points are converted first.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
sys.path.insert(0, HERE)
import factory_gate as gate
import factory_roofs as roofs
import factory_seal as seal
import factory_states as layout
import factory_travel as travel
import slab_works_check as base

FILES = {100: "factory.glb", 60: "factory-wear60.glb", 25: "factory-wear25.glb", 0: "factory-wreck.glb"}
PREFIX = "factory_"
BOX = {"x": 3.0, "y": 2.0, "z": 1.5}
TOLERANCE = base.TOLERANCE
MAX_ISLANDS = 3
RESHAPED = ("walls", "gate_frame", "stack", "pilaster_")
SPAWNED = ("rubble_",)
REACH = {
    "anchor_gate_dust": 0.12, "anchor_spawn": 0.45, "anchor_stack_dust": 0.03, "anchor_crane_hook": 0.03, "smoke_hall": 0.30,
    "smoke_break": 0.30, "smoke_roof": 0.30,
}
SMOKE = {"smoke_hall": (25, 0), "smoke_break": (25, 0), "smoke_roof": (25,)}


def check_orientation(model):
    problems = []
    if model.verts("gate_frame")[:, 1].mean() >= 0:
        problems.append("gate frame is not on the -Y (south) face")
    if "stack" in model.parts and model.pivot("stack")[0] <= 0.3:
        problems.append("stack is not on the +X (east) end")
    return problems


def check_tree(model):
    problems = []
    for name in model.parts:
        expected = layout.PARENT.get(name)
        expected = expected if expected in model.parts else None
        got = model.parent_name(PREFIX + name)
        if got != (PREFIX + expected if expected else None):
            problems.append(f"{name}: parent {got}, expected {expected}")
    for anchor, host in layout.ANCHOR_HOSTS.items():
        if anchor in model.index and model.parent_name(anchor) != PREFIX + host:
            problems.append(f"{anchor}: parent {model.parent_name(anchor)}, expected {PREFIX + host}")
    return problems


def check_anchors(model):
    problems = []
    for anchor, reach in REACH.items():
        if anchor not in model.index:
            continue
        host = layout.ANCHOR_HOSTS[anchor]
        if host not in model.parts:
            problems.append(f"{anchor}: host {host} is gone")
            continue
        point = base.to_blender(model.matrices[model.index[anchor]][:3, 3][None, :])[0]
        points = model.verts(host)
        if np.any(point < points.min(axis=0) - reach) or np.any(point > points.max(axis=0) + reach):
            problems.append(f"{anchor}: {np.linalg.norm(points - point, axis=1).min():.3f} from the vertices of {host}, outside its box by more than {reach}")
    for anchor, wears in SMOKE.items():
        if (anchor in model.index) != (model.wear in wears):
            problems.append(f"{anchor}: present={anchor in model.index}, expected {model.wear in wears}")
    for anchor, host in (("anchor_gate_dust", "gate_frame"), ("anchor_spawn", "gate_frame"), ("anchor_stack_dust", "stack"), ("anchor_crane_hook", "crane")):
        if (host in model.parts) != (anchor in model.index):
            problems.append(f"{anchor}: present={anchor in model.index} but {host} present={host in model.parts}")
    return problems


def check_pivots(model, rest):
    problems = []
    for name in model.parts:
        if name.startswith(SPAWNED):
            continue
        pivot, points = model.pivot(name), model.verts(name)
        if name.startswith(RESHAPED) or name not in rest.parts:
            if np.any(pivot < points.min(axis=0) - TOLERANCE) or np.any(pivot > points.max(axis=0) + TOLERANCE):
                problems.append(f"{name}: pivot outside the part")
            continue
        now, then = base.distances(points, pivot), base.distances(rest.verts(name), rest.pivot(name))
        if any(np.abs(then - d).min() > TOLERANCE for d in now):
            problems.append(f"{name}: pivot is off its joint")
    return problems


def at_base(pivot, low):
    return abs(pivot[2] - low[2]) <= TOLERANCE


def check_rest_joints(rest):
    """Wear 100: the pivot sits on the part's real joint."""
    problems = []
    for name in rest.parts:
        pivot, points = rest.pivot(name), rest.verts(name)
        low, high = points.min(axis=0), points.max(axis=0)
        found = {
            "door_leaf": np.abs(pivot - (low + high) / 2).max() <= 2 * TOLERANCE,
            "crane": abs(pivot[2] - high[2]) <= TOLERANCE and low[1] <= pivot[1] <= high[1],
            "runway": at_base(pivot, low),
            "stack": at_base(pivot, low),
            "gate_frame": at_base(pivot, low),
            "crane_frame": at_base(pivot, low),
        }
        if name.startswith("roof_"):
            edge = {"roof_0": high[0], "roof_1": (low[0] + high[0]) / 2, "roof_2": low[0]}[name]
            found[name] = abs(pivot[2] - layout.WALL_TOP) <= TOLERANCE and abs(pivot[0] - edge) <= TOLERANCE and abs(pivot[1] - low[1] - layout.FLANK_RUN) <= TOLERANCE
        if not found.get("door_leaf" if name in layout.DOOR_LEAVES else name, True):
            problems.append(f"{name}: pivot is not on its joint")
    return problems


def own_matrix(rest, name, wear):
    state = layout.STATE[wear]
    matrix = base.rotation(layout.axis_of(name), rest.pivot(name), state.get("hinge", {}).get(name, 0.0))
    matrix[:3, 3] += state.get("shift", {}).get(name, (0.0, 0.0, 0.0))
    return matrix


def check_node_damage(model, rest):
    """The door and the crane keep rest geometry; their world pose is the cumulative damage table, parents included."""
    problems = []
    for name in layout.NODE_PARTS:
        if name not in model.parts:
            continue
        chain, current = [], name
        while current in layout.PARENT:
            chain.append(current)
            current = layout.PARENT[current]
        matrix = own_matrix(rest, current, model.wear) if current in rest.parts else np.eye(4)
        for link in reversed(chain):
            matrix = matrix @ own_matrix(rest, link, model.wear)
        expected = (np.c_[rest.verts(name), np.ones(len(rest.verts(name)))] @ matrix.T)[:, :3]
        gaps = np.array([np.linalg.norm(model.verts(name) - point, axis=1).min() for point in expected])
        if gaps.max() > TOLERANCE:
            problems.append(f"{name}: node transform is {gaps.max():.4f} off the damage table")
    return problems


def check_parts_and_walls(models):
    problems, gone, heights = [], set(), []
    for wear in layout.ORDER:
        model = models[wear]
        problems += [f"wear {wear}: {name} comes back" for name in gone if name in model.parts]
        gone |= {name for name in models[100].parts if name not in model.parts}
        heights.append((wear, model.verts("walls")[:, 2].max()))
    return problems + [f"wall tops rise {a[0]}->{b[0]}" for a, b in zip(heights, heights[1:]) if b[1] > a[1] + TOLERANCE]


def model_problems(model, rest):
    found = base.check_contract(model) + check_orientation(model) + check_tree(model) + check_anchors(model)
    found += check_pivots(model, rest) + check_node_damage(model, rest)
    box, size = base.check_box(model, BOX)
    wear_problems, mean = base.check_wear(model)
    islands = base.team_islands(model)
    found += seal.seal_problems(model.world_triangles()) + [f"working pose: {p}" for p in seal.seal_problems(travel.posed_triangles(model))]
    found += travel.travel_problems(model) + roofs.roof_problems(model) + gate.gate_problems(model) + box + wear_problems
    found += [f"{islands} TEAM islands, at most {MAX_ISLANDS}"] if islands > MAX_ISLANDS else []
    print(f"MODEL wear={model.wear} parts={len(model.parts)} tris={model.triangles()} size={size['x']:.3f}x{size['y']:.3f}x{size['z']:.3f} team_islands={islands}")
    return found, mean


def main(folder):
    problems = [f"STATE table: {p}" for p in layout.regressions() + layout.dead_entries() + layout.orphans() + layout.buried_pilasters() + layout.roof_support_problems() + layout.jamb_problems() + layout.pocket_problems()]
    models = {w: base.Model(os.path.join(folder, f), w, PREFIX) for w, f in FILES.items()}
    rest, means = models[100], []
    problems += [f"wear 100: {p}" for p in check_rest_joints(rest)]
    for wear, model in models.items():
        found, mean = model_problems(model, rest)
        means.append(mean)
        problems += [f"wear {wear}: {p}" for p in found]
    problems += check_parts_and_walls(models)
    if means != sorted(means):
        problems.append(f"G does not rise with damage: {means}")
    print("\n".join("FAIL " + p for p in problems) or "CHECK_PASS")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "public/models/meridian/structures"))
