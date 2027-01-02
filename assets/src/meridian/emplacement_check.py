#!/usr/bin/env python3
"""Checks on the four exported emplacement GLBs, in plain Python with numpy (no Blender).

nix-shell -p 'python3.withPackages (p: [p.numpy])' --run "python3 -I assets/src/meridian/emplacement_check.py public/models/meridian/structures"

Per GLB (the GLB reading, contract, box and wear checks are slab_works_check's, the node tree, anchor, pivot and wreck colour checks
structure_check's): one material, COLOR_0 only, three 512 px maps, triangle cap of the small class, the 1.0 x 1.0 x 1.3 box (never
over on X or Y, at most 5% under; the wreck is a ruin at about half height), base at z 0, gun to the north and ladder east, node tree
(the barrel on the turret, anchors under their host), pivots on their joints, the turret and barrel node transforms equal to the
damage table, the barrel axis along its node's local Y and the muzzle anchor on its tip, vertex wear (G) in each state's band with
the TEAM zone at least 0.10 lower, the committed UVs equal to the GLB UVs (structure_uv, node parts moved back to rest).
TEAM (structure_team): islands are connected components, each at least 0.30 tile across, at most 3; the share at the RTS camera is
10 to 14 percent (the small class band) in the rear view and as the 8-azimuth mean at wear 100 and 60. The wreck TEAM texels are a
neutral dark grey. Seal (barracks_seal): no ray of 16 azimuths at 4 to 45 degrees (0.005 grid) or the RTS camera at 14, 22 and 48
tiles sees the inside, at rest and with the turret and barrel in two extreme poses. Support (structure_support): every part is seated
on its declared supports and every welded piece reaches the ground. Working (emplacement_travel): the turret sweeps 360 degrees clear
of the base, the barrel tilts and recoils clear of the gun port, and nothing floats at six yaws. Across the GLBs: the damage table
only grows, parts only disappear, the casemate only falls.
Prints CHECK_PASS and exits 0, or one FAIL line per problem and exits 1. glTF axes: x width, y up, -z forward; sources use
x width, y forward, z up, so points are converted first.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
sys.path.insert(0, HERE)
import barracks_seal as seal
import emplacement_states as layout
import emplacement_travel as travel
import slab_works_check as base
import structure_check as structure
import structure_support as support
import structure_team as team
import structure_uv as uvs

FILES = {100: "emplacement.glb", 60: "emplacement-wear60.glb", 25: "emplacement-wear25.glb", 0: "emplacement-wreck.glb"}
PREFIX = "emplacement_"
MAPS = os.path.join(HERE, "emplacement_maps")
BOX = {"x": 1.0, "y": 1.0, "z": 1.3}
TRI_CAP = 1500
TOLERANCE = base.TOLERANCE
RESHAPED = ("casemate",)
SPAWNED = ("rubble_",)
REACH = {"anchor_muzzle": 0.06, "smoke_turret": 0.30, "smoke_casemate": 0.30}
SMOKE = {"smoke_turret": (25,), "smoke_casemate": (25, 0)}
HOSTED = (("anchor_muzzle", "barrel"),)
REST_PIVOTS = {"turret": layout.TURRET_PIVOT, "barrel": layout.BARREL_PIVOT}
WRECK_TEAM_LUMINANCE = 0.09
AXIS_TOLERANCE_DEGREES, MUZZLE_REACH = 1.0, 0.06


def check_orientation(model):
    problems = []
    if "barrel" in model.parts and model.verts("barrel")[:, 1].max() <= 0.3:
        problems.append("the gun does not point to +Y (north)")
    if "ladder" in model.parts and model.verts("ladder")[:, 0].mean() <= 0.3:
        problems.append("the ladder is not on the +X (east) side")
    return problems


def node_matrix(rest, name, wear):
    """World matrix (source axes) of a node part at the damage table's pose: the turret yaw, then the barrel tilt on top of it."""
    turn = base.rotation(layout.AXES["turret"], rest.pivot("turret"), layout.own_hinge(wear, "turret"))
    if name == "turret":
        return turn
    return turn @ base.rotation(layout.AXES["barrel"], rest.pivot("barrel"), layout.own_hinge(wear, "barrel"))


def check_node_damage(model, rest):
    """The turret and the barrel keep rest geometry and carry the damage table's hinges as their node transform."""
    problems = []
    for name in layout.NODE_PARTS:
        if name not in model.parts:
            continue
        points = rest.verts(name)
        expected = (np.c_[points, np.ones(len(points))] @ node_matrix(rest, name, model.wear).T)[:, :3]
        actual = model.verts(name)
        gaps = np.array([np.linalg.norm(actual - point, axis=1).min() for point in expected])
        if gaps.max() > TOLERANCE:
            problems.append(f"{name}: node transform is {gaps.max():.4f} off the damage table")
    return problems


def check_rest_joints(rest):
    """Wear 100: the turret pivots on the collar top at its axis, the barrel on the trunnion, the node origins are the table's."""
    problems = []
    for name, pivot in REST_PIVOTS.items():
        if np.abs(rest.pivot(name) - np.array(pivot)).max() > TOLERANCE:
            problems.append(f"{name}: pivot {np.round(rest.pivot(name), 3).tolist()} is not the joint {list(pivot)}")
    return problems


def check_barrel_axis(model):
    """The barrel's own local Y is its axis (within a degree) and the muzzle anchor sits on its tip."""
    if "barrel" not in model.parts:
        return []
    local = model.local_verts("barrel")
    axis = np.linalg.svd(local - local.mean(axis=0), full_matrices=False)[2][0]
    angle = float(np.degrees(np.arccos(min(1.0, abs(axis[1])))))
    problems = [f"barrel axis is {angle:.2f} degrees off its node's local Y"] if angle > AXIS_TOLERANCE_DEGREES else []
    tip = model.verts("barrel")
    point = base.to_blender(model.matrices[model.index["anchor_muzzle"]][:3, 3][None, :])[0]
    if np.linalg.norm(tip - point, axis=1).min() > MUZZLE_REACH:
        problems.append("anchor_muzzle is not on the barrel tip")
    return problems


def rest_points(model, name):
    """The part's corners at rest: node parts are their node-local corners plus their rest node origin."""
    if name in REST_PIVOTS:
        return model.local_verts(name) + np.array(REST_PIVOTS[name])
    return model.verts(name)


def check_uv(model):
    return uvs.uv_rest_problems(model, MAPS, rest_points)


def geometry_problems(model):
    """The pose-free checks: the seal of the skin at rest, seating on the declared supports and reach to the ground."""
    by_part = model.triangles_by_part()
    found = seal.seal_problems(model.world_triangles())
    return found + support.seat_problems(by_part, layout.SUPPORTS) + support.connectivity_problems(by_part, layout.GUIDED)


def working_problems(model):
    """The checks with the turret and barrel moved: their sweep, gun, floating at several yaws and the seal in extreme poses."""
    found = travel.working_problems(model)
    for label, soup in travel.posed_soups(model):
        found += [f"posed {label}: {problem}" for problem in seal.seal_problems(soup)]
    return found


def contract_problems(model):
    found = base.check_contract(model)
    return found + ([f"{model.triangles()} triangles over the small class cap {TRI_CAP}"] if model.triangles() > TRI_CAP else [])


def model_problems(model, rest):
    found = contract_problems(model) + check_orientation(model) + check_barrel_axis(model)
    found += structure.tree_problems(model, PREFIX, layout.PARENT, layout.ANCHOR_HOSTS)
    found += structure.anchor_problems(model, layout.ANCHOR_HOSTS, REACH, SMOKE, HOSTED)
    found += structure.pivot_problems(model, rest, RESHAPED, SPAWNED) + check_node_damage(model, rest)
    found += structure.wreck_team_problems(model, WRECK_TEAM_LUMINANCE) + team.team_problems(model, "small")
    box, size = base.check_box(model, BOX)
    wear_problems, mean = base.check_wear(model)
    found += geometry_problems(model) + working_problems(model) + box + wear_problems + check_uv(model)
    print(f"MODEL wear={model.wear} parts={len(model.parts)} tris={model.triangles()} size={size['x']:.3f}x{size['y']:.3f}x{size['z']:.3f}")
    return found, mean


def check_parts_and_casemate(models):
    problems = structure.parts_only_disappear(models, layout.ORDER)
    tops = [(wear, models[wear].verts("casemate")[:, 2].max()) for wear in layout.ORDER]
    return problems + [f"casemate top rises {a[0]}->{b[0]}" for a, b in zip(tops, tops[1:]) if b[1] > a[1] + TOLERANCE]


def main(folder):
    problems = [f"STATE table: {p}" for p in layout.table_problems()]
    models = {w: base.Model(os.path.join(folder, f), w, PREFIX) for w, f in FILES.items()}
    rest, means = models[100], []
    problems += [f"wear 100: {p}" for p in check_rest_joints(rest)]
    for wear, model in models.items():
        found, mean = model_problems(model, rest)
        means.append(mean)
        problems += [f"wear {wear}: {p}" for p in found]
    problems += check_parts_and_casemate(models)
    if means != sorted(means):
        problems.append(f"G does not rise with damage: {means}")
    print("\n".join("FAIL " + p for p in problems) or "CHECK_PASS")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "public/models/meridian/structures"))
