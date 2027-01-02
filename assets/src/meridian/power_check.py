#!/usr/bin/env python3
"""Checks on the four exported power plant GLBs, in plain Python with numpy (no Blender).

nix-shell -p 'python3.withPackages (p: [p.numpy])' --run "python3 -I assets/src/meridian/power_check.py public/models/meridian/structures"

Per GLB (the GLB reading, contract, box and wear checks are slab_works_check's): one material, COLOR_0 only, three 512 px maps,
triangle cap, the 2.0 x 2.0 x 1.0 box (never over on X or Y, at most 5% under; the wreck is a ruin at about half height), base at
z 0, entry south and stacks east, node tree (the door on the gate frame, the turbine and vents on the west roof half, the stacks
and guy anchors on the east half), anchors under their host part and on its geometry, pivots on their joints, no node carries a
transform (nothing moves), vertex wear (G) in each state's band with the TEAM zone at least 0.10 lower, the committed UVs equal to
the GLB UVs (power_uv).
TEAM (structure_team): islands are connected components, each at least 0.30 tile across, at most 3; the share at the RTS camera
is 8 to 12 percent (the medium class band) in the rear view and as the 8-azimuth mean at wear 100 and 60, and every island is at
least 0.10 wide (twice its area over its boundary length). The wreck TEAM texels
are a neutral dark grey (barracks_png). Seal (barracks_seal): no ray of 16 azimuths at 4 to 45 degrees (0.005 grid) or the RTS
camera at 14, 22 and 48 tiles sees the inside. Interior (power_interior): in the states with both roof halves and the door, no
ray reaches the hall: parallel rays every 15 degrees of azimuth at 4 to 45 degrees elevation, the RTS camera at 14, 22 and 48
tiles from 8 azimuths, and a fine sweep of the door every 1 degree of azimuth at 0.5 to 45 degrees elevation (structure_sweep).
Stacks (check_stacks_read): at least 0.25 tall over the roof. Support (power_support): every part is seated on its declared
supports and every welded piece reaches the ground; each roof half sits on its wall tops (factory_roofs). Across the GLBs: the
damage table only grows, parts only disappear, wall tops only fall.
Prints CHECK_PASS and exits 0, or one FAIL line per problem and exits 1. glTF axes: x width, y up, -z forward; sources use
x width, y forward, z up, so points are converted first.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
sys.path.insert(0, HERE)
import barracks_png as texture
import barracks_seal as seal
import factory_roofs as roofs
import power_interior as interior
import power_states as layout
import power_support as support
import power_uv as uvs
import slab_works_check as base
import structure_team as team

FILES = {100: "power.glb", 60: "power-wear60.glb", 25: "power-wear25.glb", 0: "power-wreck.glb"}
PREFIX = "power_"
BOX = {"x": 2.0, "y": 2.0, "z": 1.0}
TOLERANCE = base.TOLERANCE
RESHAPED = ("walls", "gate_frame", "stack_")
SPAWNED = ("rubble_",)
REACH = {
    "anchor_gate_dust": 0.12, "anchor_exhaust_0": 0.03, "anchor_exhaust_1": 0.03, "anchor_hum": 0.03,
    "smoke_hall": 0.30, "smoke_break": 0.30, "smoke_roof": 0.30,
}
SMOKE = {"smoke_hall": (25, 0), "smoke_break": (25, 0), "smoke_roof": (25,)}
HOSTED = (
    ("anchor_gate_dust", "gate_frame"), ("anchor_exhaust_0", "stack_0"), ("anchor_exhaust_1", "stack_1"), ("anchor_hum", "turbine"),
)
WRECK_TEAM_LUMINANCE, WRECK_TEAM_SPREAD = 0.09, 0.03
STACK_MIN_HEIGHT = 0.25
TEAM_MIN_WIDTH = 0.10


def check_orientation(model):
    problems = []
    if model.verts("gate_frame")[:, 1].mean() >= 0:
        problems.append("gate frame is not on the -Y (south) face")
    if "stack_0" in model.parts and model.pivot("stack_0")[0] <= 0.1:
        problems.append("stack_0 is not on the +X (east) half")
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
    for anchor, host in HOSTED:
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


def check_rest_joints(rest):
    """Wear 100: a roof half pivots on its joint at the wall top, the door on its centre, every other part on its lowest point."""
    problems = []
    for name in rest.parts:
        pivot, points = rest.pivot(name), rest.verts(name)
        low, high = points.min(axis=0), points.max(axis=0)
        if name in layout.ROOFS:
            found = abs(pivot[2] - layout.WALL_TOP) <= TOLERANCE and abs(pivot[0] - layout.JOINT_X) <= TOLERANCE
        elif name == "door":
            found = np.abs(pivot - (low + high) / 2).max() <= 2 * TOLERANCE
        else:
            found = abs(pivot[2] - low[2]) <= TOLERANCE
        if not found:
            problems.append(f"{name}: pivot is not on its joint")
    return problems


def check_no_node_motion(model):
    """Nothing animates: every node sits at its pivot with no rotation or scale."""
    problems = []
    for name, node in model.parts.items():
        matrix = model.matrices[node]
        if not np.allclose(matrix[:3, :3], np.eye(3), atol=1e-6):
            problems.append(f"{name}: node carries a rotation or scale")
    return problems


def check_wreck_team(model):
    if model.wear != 0:
        return []
    found = texture.team_luminance(model)
    if found is None:
        return ["the wreck has no TEAM part to grey out"]
    luminance, spread = found
    print(f"WRECK_TEAM luminance={luminance:.3f} spread={spread:.3f}")
    problems = [f"wreck TEAM luminance {luminance:.3f} above {WRECK_TEAM_LUMINANCE}"] if luminance > WRECK_TEAM_LUMINANCE else []
    return problems + ([f"wreck TEAM texels differ by {spread:.3f} between channels"] if spread > WRECK_TEAM_SPREAD else [])


def check_stacks_read(model):
    """Each stack reaches the top the state table gives it; a whole stack stands tall enough over the roof to read at RTS zoom."""
    problems = []
    for name in layout.STACK_SITES:
        if name not in model.parts:
            continue
        top, expected = model.verts(name)[:, 2].max(), layout.stack_top(model.wear, name)
        if abs(top - expected) > TOLERANCE:
            problems.append(f"{name} tops out at {top:.3f}, the damage table says {expected}")
        if expected == layout.STACK_TOP and top - layout.LID_TOP < STACK_MIN_HEIGHT:
            problems.append(f"{name} stands {top - layout.LID_TOP:.2f} over the roof, at least {STACK_MIN_HEIGHT}")
    return problems


def check_parts_and_walls(models):
    problems, gone, heights = [], set(), []
    for wear in layout.ORDER:
        model = models[wear]
        problems += [f"wear {wear}: {name} comes back" for name in gone if name in model.parts]
        gone |= {name for name in models[100].parts if name not in model.parts}
        heights.append((wear, model.verts("walls")[:, 2].max()))
    return problems + [f"wall tops rise {a[0]}->{b[0]}" for a, b in zip(heights, heights[1:]) if b[1] > a[1] + TOLERANCE]


def geometry_problems(model):
    """What the GLB says about itself: seal, closed skin, roof seating and part seating."""
    found = seal.seal_problems(model.world_triangles()) + interior.interior_problems(model) + roofs.roof_problems(model)
    return found + support.support_problems(model.triangles_by_part())


def model_problems(model, rest):
    found = base.check_contract(model) + check_orientation(model) + check_tree(model) + check_anchors(model)
    found += check_pivots(model, rest) + check_no_node_motion(model) + check_wreck_team(model) + check_stacks_read(model) + team.team_problems(model, "medium", TEAM_MIN_WIDTH)
    box, size = base.check_box(model, BOX)
    wear_problems, mean = base.check_wear(model)
    found += geometry_problems(model) + box + wear_problems + uvs.uv_problems(model)
    print(f"MODEL wear={model.wear} parts={len(model.parts)} tris={model.triangles()} size={size['x']:.3f}x{size['y']:.3f}x{size['z']:.3f}")
    return found, mean


def main(folder):
    problems = [f"STATE table: {p}" for p in layout.table_problems()]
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
