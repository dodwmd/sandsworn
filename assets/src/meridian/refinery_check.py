#!/usr/bin/env python3
"""Checks on the four exported refinery GLBs, in plain Python with numpy (no Blender).

nix-shell -p 'python3.withPackages (p: [p.numpy])' --run "python3 -I assets/src/meridian/refinery_check.py public/models/meridian/structures"

Per GLB (the GLB reading, contract, box, wear and TEAM island checks are slab_works_check's): one material, COLOR_0 only, three
512 px maps, triangle cap, the 3.0 x 2.0 x 1.4 box (never over, at most 5% under; the wreck is a ruin at about half height), base
at z 0, gantry on the east dock and silo at the west end, node tree (the gantry head on the gantry legs, every other part a root,
anchors under their host), anchors on their host's geometry, pivots on their joints (a rigid part keeps its pivot distance to every
vertex, a reshaped mass keeps the pivot on it), the head's node transform equal to the damage table, vertex wear (G) in each
state's band with the TEAM zone at least 0.10 lower, at most 3 TEAM islands in every state. Every present part stands on its
declared support in every state (refinery_seating). No ray from the RTS camera sees the inside of the model, at rest or with the
head lowered (refinery_seal), the head has room for its full travel (refinery_travel: swept surface points, and exact triangle
crossings with the head lowered), and the shipped harvester GLB parked on anchor_dock touches no part, with the head at its pose and
lowered (refinery_dock: exact triangle crossings against every harvester part, and the lowered head with 0.02 to spare). Across the GLBs: the damage table only
grows, parts only disappear, mass tops only fall. The seating and the seal checks are proved on planted faults first.
Prints CHECK_PASS and exits 0, or one FAIL line per problem and exits 1. glTF axes: x width, y up, -z forward; sources use
x width, y forward, z up, so points are converted first.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
sys.path.insert(0, HERE)
import refinery_dock as dock
import refinery_seal as seal
import refinery_seating as seating
import refinery_states as layout
import refinery_travel as travel
import slab_works_check as base
import structure_seal as raster

FILES = {100: "refinery.glb", 60: "refinery-wear60.glb", 25: "refinery-wear25.glb", 0: "refinery-wreck.glb"}
PREFIX = "refinery_"
BOX = {"x": 3.0, "y": 2.0, "z": 1.4}
TOLERANCE = base.TOLERANCE
MAX_ISLANDS = 3
HARVESTER_RAISED = 0.10
HARVESTER_GLB = os.path.join("..", "units", "harvester.glb")
RESHAPED = ("silo", "shed_", "tower", "stack")
SPAWNED = ("rubble_",)
REACH = {
    "anchor_unload_dust": 0.05, "anchor_dock": 0.05, "anchor_ingot_slot": 0.03, "anchor_stack_dust": 0.03, "smoke_shed": 0.30,
    "smoke_silo": 0.30, "smoke_tower": 0.30,
}
SMOKE = {"smoke_shed": (25, 0), "smoke_tower": (25, 0), "smoke_silo": (0,)}
HOSTED = {"anchor_unload_dust": "gantry_head", "anchor_ingot_slot": "ingot_1", "anchor_stack_dust": "stack"}
MASS_NAMES = ("silo", "shed_n", "shed_s", "tower")


def check_orientation(model):
    problems = []
    if "gantry_legs" in model.parts and model.verts("gantry_legs")[:, 0].mean() <= 0.9:
        problems.append("gantry legs are not on the +X (east) dock")
    if model.verts("silo")[:, 0].mean() >= -0.7:
        problems.append("silo is not at the -X (west) end")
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


def check_anchor_reach(model):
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
    return problems


def dock_anchor_problems(model):
    """anchor_dock is the centre of the parked harvester, on the deck."""
    if "anchor_dock" not in model.index:
        return ["anchor_dock is missing"]
    point = base.to_blender(model.matrices[model.index["anchor_dock"]][:3, 3][None, :])[0]
    expected = np.array([*layout.DOCK_AT, layout.DECK])
    return [] if np.abs(point - expected).max() <= TOLERANCE else [f"anchor_dock is at {point.round(3).tolist()}, the harvester stands at {expected.tolist()}"]


def check_anchors(model):
    problems = check_anchor_reach(model)
    for anchor, wears in SMOKE.items():
        if (anchor in model.index) != (model.wear in wears):
            problems.append(f"{anchor}: present={anchor in model.index}, expected {model.wear in wears}")
    for anchor, host in HOSTED.items():
        if (host in model.parts) != (anchor in model.index):
            problems.append(f"{anchor}: present={anchor in model.index} but {host} present={host in model.parts}")
    problems += dock_anchor_problems(model)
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


def check_rest_joints(rest):
    """Wear 100: the head's pivot is its centre, every other part's pivot is at its base (the gallery's is on its west end)."""
    problems = []
    for name in rest.parts:
        pivot, points = rest.pivot(name), rest.verts(name)
        low, high = points.min(axis=0), points.max(axis=0)
        if name == "gantry_head":
            found = np.abs(pivot - (low + high) / 2).max() <= 2 * TOLERANCE
        elif name == "gallery":
            found = abs(pivot[0] - low[0]) <= TOLERANCE and abs(pivot[1]) <= TOLERANCE
        else:
            found = abs(pivot[2] - low[2]) <= TOLERANCE
        if not found:
            problems.append(f"{name}: pivot is not on its joint")
    return problems


def own_matrix(name, wear):
    state = layout.STATE[wear]
    matrix = np.eye(4)
    matrix[:3, 3] = state.get("shift", {}).get(name, (0.0, 0.0, 0.0))
    return matrix


def check_node_damage(model, rest):
    """The head keeps rest geometry; its world pose is the damage table, parents included."""
    problems = []
    for name in layout.NODE_PARTS:
        if name not in model.parts:
            continue
        matrix = own_matrix(layout.PARENT[name], model.wear) @ own_matrix(name, model.wear)
        expected = (np.c_[rest.verts(name), np.ones(len(rest.verts(name)))] @ matrix.T)[:, :3]
        gaps = np.array([np.linalg.norm(model.verts(name) - point, axis=1).min() for point in expected])
        if gaps.max() > TOLERANCE:
            problems.append(f"{name}: node transform is {gaps.max():.4f} off the damage table")
    return problems


def check_parts_and_tops(models):
    problems, gone, tops = [], set(), []
    for wear in layout.ORDER:
        model = models[wear]
        problems += [f"wear {wear}: {name} comes back" for name in gone if name in model.parts]
        gone |= {name for name in models[100].parts if name not in model.parts}
        tops.append((wear, {name: model.verts(name)[:, 2].max() for name in MASS_NAMES}))
    for (before, earlier), (after, later) in zip(tops, tops[1:]):
        problems += [f"{name} top rises {before}->{after}" for name in MASS_NAMES if later[name] > earlier[name] + TOLERANCE]
    return problems


def soup_without_top(by_part, name):
    """The soup with every upward triangle of one part removed (a planted hole in the skin)."""
    out = dict(by_part)
    triangles = by_part[name]
    normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    out[name] = triangles[normals[:, 2] <= 0.9 * np.linalg.norm(normals, axis=1)]
    return out


class PlantedObstacle:
    """A model with one extra part, a box in the path of the gantry head."""

    def __init__(self, model):
        self.model = model

    def __getattr__(self, name):
        return getattr(self.model, name)

    def triangles_by_part(self):
        by_part = self.model.triangles_by_part()
        by_part["planted"] = box_triangles((1.00, 1.12), (-0.10, 0.10), (1.10, 1.17))
        return by_part


def box_triangles(xs, ys, zs):
    corners = np.array([[x, y, z] for z in zs for y in ys for x in xs])
    faces = ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3))
    return np.array([corners[[a, b, c]] for a, b, c, d in faces for a, b, c in ((a, b, c), (a, c, d))])


def selftests(model, harvester):
    """The seating check must fail a lifted roof and a sunk cap, the seal a roof without its top, the travel a box under the hood, the dock a harvester standing too high."""
    by_part = model.triangles_by_part()
    lifted = {**by_part, "roof_s": by_part["roof_s"] + np.array([0.0, 0.0, 0.05])}
    sunk = {**by_part, "silo_cap": by_part["silo_cap"] - np.array([0.0, 0.0, 0.03])}
    problems = []
    for label, planted, name in (("lifted roof", lifted, "roof_s"), ("sunk cap", sunk, "silo_cap")):
        if not any(p.startswith(name) for p in seating.seating_problems(planted)):
            problems.append(f"seating check misses a {label}")
    holed = np.concatenate(list(soup_without_top(by_part, "roof_s").values()))
    direction = seal.parallel_directions(45)[0]
    if not raster.view_defects(holed, raster.parallel_view(direction)._replace(spacing=seal.PARALLEL_SPACING))[0]:
        problems.append("seal check misses a roof without its top")
    if not travel.travel_problems(PlantedObstacle(model)):
        problems.append("travel check misses a box in the path of the head")
    if not dock.dock_problems(model, harvester, HARVESTER_RAISED):
        problems.append(f"dock check misses a harvester standing {HARVESTER_RAISED} too high")
    return problems


def lowered_triangles(model):
    return np.concatenate(list(dock.lowered(model.triangles_by_part()).values()))


def model_problems(model, rest, harvester):
    found = base.check_contract(model) + check_orientation(model) + check_tree(model) + check_anchors(model)
    found += check_pivots(model, rest) + check_node_damage(model, rest)
    box, size = base.check_box(model, BOX)
    wear_problems, mean = base.check_wear(model)
    islands = base.team_islands(model)
    found += seating.model_problems(model) + travel.travel_problems(model) + travel.lowered_crossings(model) + dock.dock_problems(model, harvester)
    found += seal.seal_problems(model.world_triangles()) + [f"working pose: {p}" for p in seal.seal_problems(travel.posed_triangles(model))]
    found += [f"head 0.15 below its pose: {p}" for p in seal.seal_problems(lowered_triangles(model))] if layout.shift_along(model.wear, "gantry_head", 2) else []
    found += box + wear_problems
    found += [f"{islands} TEAM islands, at most {MAX_ISLANDS}"] if islands > MAX_ISLANDS else []
    print(f"MODEL wear={model.wear} parts={len(model.parts)} tris={model.triangles()} size={size['x']:.3f}x{size['y']:.3f}x{size['z']:.3f} team_islands={islands}")
    return found, mean


def state_problems():
    found = layout.regressions() + layout.dead_entries() + layout.orphans() + layout.roof_support_problems() + layout.broken_tops()
    return [f"STATE table: {p}" for p in found]


def main(folder):
    problems = state_problems()
    models = {w: base.Model(os.path.join(folder, f), w, PREFIX) for w, f in FILES.items()}
    rest, means = models[100], []
    harvester = base.Model(os.path.join(folder, HARVESTER_GLB), 100, "harvester_")
    problems += [f"wear 100: {p}" for p in check_rest_joints(rest) + selftests(rest, harvester)]
    for wear, model in models.items():
        found, mean = model_problems(model, rest, harvester)
        means.append(mean)
        problems += [f"wear {wear}: {p}" for p in found]
    problems += check_parts_and_tops(models)
    if means != sorted(means):
        problems.append(f"G does not rise with damage: {means}")
    print("\n".join("FAIL " + p for p in problems) or "CHECK_PASS")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "public/models/meridian/structures"))
