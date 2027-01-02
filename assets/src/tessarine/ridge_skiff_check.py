#!/usr/bin/env python3
"""Validate the four ridge skiff GLBs: format, budget, envelope, node tree, pivots, recoil axis, damage order, wear row, T2, T4, T5, TEAM, value split.

nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/ridge_skiff_check.py public/models/tessarine/units"
Prints one FAIL line per finding and CHECK_OK when there is none. Model axes: x width, y forward, z up (see ridge_skiff_glb).
"""

import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import ridge_skiff_glb as glb
import ridge_skiff_states as states
import ridge_skiff_team as team
import ridge_skiff_value as value
import ridge_skiff_wear as wear_spec

BOX = np.array([0.70, 1.10, 0.50])
EDGE = 0.005
REST_SLACK = 0.03
TRIANGLES = 1000
TRIANGLE_CAP = 1500
MAP_SIZE = 512
GROUND_GAP = 0.15
GROUND_TOLERANCE = 0.005
MIN_TEAM_SHARE, MAX_TEAM_SHARE = 0.10, 0.14
MAX_ISLANDS = 2
MIN_ISLAND_EXTENT = 0.25
STUB_FRACTION = 0.6
MIN_SLAB = 0.04
MAX_STAY_WIDTH = 0.06
RUNNER_OFFSET, OFFSET_SLACK = 0.05, 0.005
SLACK_SAG = 0.015
PIVOT_SLACK = 0.02
AXIS_DEGREES = 1.0
VOID_SHARE = 0.10
GROUND_CONTACT = 0.02
ROOT_PARTS = ("hull", "runner_L", "runner_R")
PRESENT = set(ROOT_PARTS) | set(states.PARENT) | {"sail", "barrel"}
ATTRIBUTES = {"POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"}


def expected_parts(wear):
    return {name for name in PRESENT if not states.is_gone(wear, name)}


def check_format(model, wear):
    doc, found = model.document, []
    if len(doc["materials"]) != 1 or len(doc["textures"]) != 3 or len(doc["images"]) != 3:
        found.append("not one material with three textures")
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            if set(prim["attributes"]) != ATTRIBUTES:
                found.append(f"attributes {sorted(prim['attributes'])}")
    pbr = doc["materials"][0]["pbrMetallicRoughness"]
    if doc["materials"][0]["occlusionTexture"]["index"] != pbr["metallicRoughnessTexture"]["index"]:
        found.append("occlusion and metallicRoughness are not one texture")
    found += [f"map {glb.png_size(blob)} is not {MAP_SIZE}" for blob in model.images() if glb.png_size(blob) != (MAP_SIZE, MAP_SIZE)]
    count = glb.triangle_count(model)
    if count > TRIANGLE_CAP or (wear == 100 and count > TRIANGLES):
        found.append(f"{count} triangles")
    return found


def check_envelope(model, wear):
    points = np.vstack([model.world_vertices(node) for node in model.parts().values()])
    size, low = points.max(axis=0) - points.min(axis=0), points.min(axis=0)
    found = [f"axis {axis} size {size[i]:.3f} over box {BOX[i]}" for i, axis in enumerate("xyz") if size[i] > BOX[i] + EDGE]
    if wear == 100 and (size < BOX - REST_SLACK).any():
        found.append(f"rest size {size.round(3)} under box {BOX}")
    if abs(low[2]) > 1e-3:
        found.append(f"base at z {low[2]:.4f}")
    return found


def check_tree(model, wear):
    parts, found = model.parts(), []
    if set(parts) != expected_parts(wear):
        found.append(f"parts {sorted(parts)} != {sorted(expected_parts(wear))}")
    for name, parent in states.PARENT.items():
        if name in parts and model.parent.get(parts[name]) != model.index.get(glb.PREFIX + parent):
            found.append(f"{name} is not under {parent}")
    for anchor, host in states.ANCHOR_HOSTS.items():
        if anchor not in model.index or model.parent.get(model.index[anchor]) != model.index.get(glb.PREFIX + host):
            found.append(f"{anchor} is not under {host}")
    if sum(1 for n in model.index if n.startswith("anchor_muzzle")) != 1:
        found.append("not exactly one anchor_muzzle")
    return found


def inside(points, low, high):
    return bool(((points >= low - PIVOT_SLACK) & (points <= high + PIVOT_SLACK)).all())


def joint_hosts(parts, name):
    """Geometry the pivot of a moving part must sit in: itself, and for a sail the mast it turns on (the hull once the mast is gone)."""
    return [name] if name != "sail" else ["mast" if "mast" in parts else "hull"]


def check_pivots(model):
    found, parts = [], model.parts()
    for name, node in parts.items():
        if name in states.NODE or name in ("barrel", "sail"):
            pivot = model.pivot(node)
            for host in joint_hosts(parts, name):
                verts = model.world_vertices(parts[host])
                if not inside(pivot, verts.min(axis=0), verts.max(axis=0)):
                    found.append(f"pivot of {name} {pivot.round(3)} is not on {host}")
    return found


def principal_axis(points):
    centred = points - points.mean(axis=0)
    return np.linalg.svd(centred, full_matrices=False)[2][0]


def check_barrel(model):
    barrel = model.parts().get("barrel")
    if barrel is None:
        return []
    axis, long_axis = model.axis(barrel), principal_axis(model.world_vertices(barrel))
    degrees = math.degrees(math.acos(min(1.0, abs(float(axis @ long_axis)))))
    found = [f"barrel node axis is {degrees:.2f} degrees off the barrel" ] if degrees > AXIS_DEGREES else []
    verts, muzzle = model.world_vertices(barrel), model.anchor("anchor_muzzle")
    centre = verts.mean(axis=0)
    off_axis = np.linalg.norm(np.cross(muzzle - centre, axis))
    tip = (verts @ axis).max() - (muzzle @ axis)
    if off_axis > 0.01 or abs(tip) > 0.03:
        found.append(f"anchor_muzzle is {off_axis:.3f} off the axis and {tip:.3f} from the tip")
    return found


def rotation_angle(model, node):
    matrix = model.world[node][:3, :3]
    scale = np.linalg.norm(matrix, axis=0)
    return math.degrees(math.acos(max(-1.0, min(1.0, (np.trace(matrix / scale) - 1.0) / 2.0))))


def check_damage(models):
    found = states.regressions() + states.dead_entries()
    for name in states.NODE:
        angles = [rotation_angle(m, m.parts()[name]) for _, m in models if name in m.parts()]
        if any(b < a - 0.5 for a, b in zip(angles, angles[1:])):
            found.append(f"{name} rotation angles {np.round(angles, 1)} shrink")
    found += check_rest_parts(models)
    return found


def sorted_rows(points):
    """Unique positions: split vertices (UV seams, hard edges) differ between states and must not count."""
    return np.unique(np.round(points, 4), axis=0)


def same_points(a, b):
    return a.shape == b.shape and bool(np.allclose(a, b, atol=2e-4))


def check_rest_parts(models):
    """Parts without a rebuilt variant keep the same local geometry in every state."""
    found = []
    base = dict(models)[100]
    rebuilt = {name for wear in states.ORDER for name in states.VARIANT[wear]}
    for name, node in base.parts().items():
        for wear, model in models:
            if name not in rebuilt and name in model.parts():
                if not same_points(sorted_rows(model.local_vertices(model.parts()[name])), sorted_rows(base.local_vertices(node))):
                    found.append(f"{name} local geometry differs at wear {wear}")
    return found


def check_wear(model, wear):
    reds, greens, found = [], [], []
    for node in model.parts().values():
        colours = model.corner_colours(node)
        reds.append(colours[:, 0])
        greens.append(colours[:, 1])
    reds, greens = np.concatenate(reds), np.concatenate(greens)
    skin, frame = greens[reds < team.TEAM_LEVEL].mean(), greens[reds >= team.TEAM_LEVEL].mean()
    if abs(skin - wear_spec.TARGET_MEAN[wear]) > wear_spec.TOLERANCE:
        found.append(f"wear {wear}: non-TEAM G mean {skin:.3f} vs {wear_spec.TARGET_MEAN[wear]}")
    if skin - frame < wear_spec.TEAM_DROP_MIN - 0.005:
        found.append(f"wear {wear}: TEAM G {frame:.3f} is not {wear_spec.TEAM_DROP_MIN} below {skin:.3f}")
    return found


def check_ground(model, wear):
    found = []
    for name, node in model.parts().items():
        verts = model.world_vertices(node)
        if name.startswith("runner"):
            mid = (verts[:, 1].min() + verts[:, 1].max()) / 2
            middle = verts[np.abs(verts[:, 1] - mid) < 0.06]
            if wear == 100 and middle[:, 2].min() < GROUND_GAP - GROUND_TOLERANCE:
                found.append(f"{name} has {middle[:, 2].min():.3f} of air under the middle")
            touching = verts[verts[:, 2] < 0.05]
            if wear == 100 and (np.abs(touching[:, 1] - mid) < 0.30).any():
                found.append(f"{name} touches the ground away from its ends")
        elif wear == 100 and verts[:, 2].min() < GROUND_GAP - GROUND_TOLERANCE:
            found.append(f"{name} hangs {verts[:, 2].min():.3f} above the ground, under {GROUND_GAP}")
    return found


SIDE_CELLS = 200


def side_silhouette(model):
    """Boolean grid (z rows, y columns) of the side view, and the y range of the ground contacts."""
    triangles = model.all_triangles()
    low, high = triangles.reshape(-1, 3).min(axis=0), triangles.reshape(-1, 3).max(axis=0)
    ys, zs = np.linspace(low[1], high[1], SIDE_CELLS), np.linspace(low[2], high[2], SIDE_CELLS)
    grid = np.zeros((SIDE_CELLS, SIDE_CELLS), bool)
    for tri in triangles:
        y0, y1, z0, z1 = tri[:, 1].min(), tri[:, 1].max(), tri[:, 2].min(), tri[:, 2].max()
        grid[np.ix_((zs >= z0) & (zs <= z1), (ys >= y0) & (ys <= y1))] |= _fill(tri, ys, zs)
    on_ground = triangles.reshape(-1, 3)[triangles.reshape(-1, 3)[:, 2] < GROUND_CONTACT]
    return grid, (np.searchsorted(ys, on_ground[:, 1].min()), np.searchsorted(ys, on_ground[:, 1].max()))


def outside_cells(grid):
    """Background cells connected to the border of the grid."""
    reached = np.zeros_like(grid)
    todo = [(r, c) for r in range(SIDE_CELLS) for c in (0, SIDE_CELLS - 1)] + [(r, c) for c in range(SIDE_CELLS) for r in (0, SIDE_CELLS - 1)]
    while todo:
        r, c = todo.pop()
        if 0 <= r < SIDE_CELLS and 0 <= c < SIDE_CELLS and not grid[r, c] and not reached[r, c]:
            reached[r, c] = True
            todo += [(r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)]
    return reached


def side_void(model):
    """T2: background cells enclosed by the silhouette, plus background under the chassis between the ground contacts, over the
    side view bounding rectangle. Space outside the outline and above the hull does not count."""
    grid, (first, last) = side_silhouette(model)
    enclosed = ~grid & ~outside_cells(grid)
    covered_above = np.flip(np.cumsum(np.flip(grid, axis=0), axis=0), axis=0) > 0
    under = ~grid & covered_above
    under[:, :first] = under[:, last + 1 :] = False
    return float((enclosed | under).mean())


def _fill(tri, xs, zs):
    a, b, c = tri[:, 1:3]
    px, pz = np.meshgrid(xs[(xs >= tri[:, 1].min()) & (xs <= tri[:, 1].max())], zs[(zs >= tri[:, 2].min()) & (zs <= tri[:, 2].max())])
    d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(d) < 1e-12:
        return np.zeros(px.shape, bool)
    w1 = ((px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (pz - a[1])) / d
    w2 = ((b[0] - a[0]) * (pz - a[1]) - (px - a[0]) * (b[1] - a[1])) / d
    return (w1 >= 0) & (w2 >= 0) & (w1 + w2 <= 1)


def check_team(model, wear):
    found, values = [], team.shares(model)
    rear, mean = values[0], sum(values.values()) / len(values)
    extents = team.island_extents(model)
    print(f"TEAM_SHARE wear={wear} rear={rear:.3f} mean8={mean:.3f} islands={len(extents)} extents={[round(e, 2) for e in extents]}")
    if wear in (100, 60) and not all(MIN_TEAM_SHARE <= v <= MAX_TEAM_SHARE for v in (rear, mean)):
        found.append(f"wear {wear}: TEAM share rear {rear:.3f} mean {mean:.3f} outside {MIN_TEAM_SHARE}-{MAX_TEAM_SHARE}")
    if len(extents) > MAX_ISLANDS:
        found.append(f"wear {wear}: {len(extents)} TEAM islands")
    if wear and any(e < MIN_ISLAND_EXTENT for e in extents):
        found.append(f"wear {wear}: a TEAM island is {min(extents):.3f} across, under {MIN_ISLAND_EXTENT}")
    outside = sorted(set(team.part_team_extents(model)) - set(states.TEAM_PARTS))
    return found + ([f"wear {wear}: TEAM faces on {outside}, not a TEAM part"] if outside else [])


def check_stubs(models):
    """At the wreck every TEAM part is a stub: its TEAM area is a fraction of the intact extent."""
    by_wear = {wear: team.part_team_extents(model) for wear, model in models}
    found = value.check_scorched_team(dict(models)[0])
    for name in states.TEAM_PARTS:
        intact, wreck = by_wear[100].get(name), by_wear[0].get(name)
        if wreck is None:
            found.append(f"wear 0: TEAM part {name} is gone, it must remain as a stub")
        elif wreck > STUB_FRACTION * intact:
            found.append(f"wear 0: TEAM part {name} spans {wreck:.3f} of {intact:.3f}, not a stub")
    return found


def stay_section(points):
    """The two widths of a long thin part (the strip's thickness and its width), square to its long axis."""
    centred = points - points.mean(axis=0)
    axes = np.linalg.svd(centred, full_matrices=False)[2]
    return [float(np.ptp(centred @ axes[k])) for k in (1, 2)]


def check_wear_row(models):
    """Chapter 11 skiff row: one stay strip (slack at 60, gone at 25) and one runner offset 0.05 at wear 25."""
    by_wear = dict(models)
    found = []
    if any("stay" not in by_wear[w].parts() for w in (100, 60)) or any("stay" in by_wear[w].parts() for w in (25, 0)):
        return ["stay must stand at wear 100 and 60 and be gone at wear 25 and 0"]
    thick, wide = sorted(stay_section(by_wear[100].world_vertices(by_wear[100].parts()["stay"])))
    if wide > MAX_STAY_WIDTH + EDGE or thick < MIN_SLAB - EDGE:
        found.append(f"stay strip is {wide:.3f} wide and {thick:.3f} thick, over the {MAX_STAY_WIDTH} luff strip width or under the {MIN_SLAB} slab")
    heights = [by_wear[w].world_vertices(by_wear[w].parts()["stay"])[:, 2].mean() for w in (100, 60)]
    if heights[0] - heights[1] < SLACK_SAG:
        found.append(f"stay hangs {heights[0] - heights[1]:.3f} lower on average at wear 60, not slack (under {SLACK_SAG})")
    rest = by_wear[100].pivot(by_wear[100].parts()["runner_R"])
    shifts = [float(np.linalg.norm(by_wear[w].pivot(by_wear[w].parts()["runner_R"]) - rest)) for w in (60, 25)]
    if abs(shifts[0]) > OFFSET_SLACK or abs(shifts[1] - RUNNER_OFFSET) > OFFSET_SLACK:
        found.append(f"runner_R offset {shifts[0]:.3f} at wear 60 and {shifts[1]:.3f} at wear 25, wanted 0 and {RUNNER_OFFSET}")
    return found


def check_void(model):
    share = side_void(model)
    print(f"SIDE_VOID {share:.3f}")
    return [f"side view void {share:.3f} under {VOID_SHARE}"] if share < VOID_SHARE else []


def check_state(model, wear):
    found = check_format(model, wear) + check_envelope(model, wear) + check_tree(model, wear) + check_pivots(model)
    found += check_barrel(model) + check_wear(model, wear) + check_ground(model, wear) + check_team(model, wear)
    if wear == 100:
        found += value.check_value(model, wear) + check_void(model)
    return [f"wear {wear}: {line}" if not line.startswith("wear") else line for line in found]


def main(directory):
    models = glb.load_states(directory)
    found = []
    for wear, model in models:
        found += check_state(model, wear)
    found += check_damage(models) + check_stubs(models) + check_wear_row(models)
    print("\n".join(f"FAIL {line}" for line in found))
    print("CHECK_OK" if not found else f"CHECK_FAILED {len(found)}")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
