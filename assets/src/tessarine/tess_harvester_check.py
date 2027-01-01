"""Check the four exported Tessarine harvester GLBs against the asset rules and chapter 11.

python3 tess_harvester_check.py [models_dir]     (default public/models/tessarine/units)
Prints PASS or FAIL per rule and exits non-zero on any failure. The seal sweep is tess_harvester_seal.py; determinism, clean
rebuild and the perturbed-UV rejection are in tess_harvester_rebuild.sh and tess_harvester_uv_check.py. Model axes: x right,
y forward, z up, in tiles.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import meridian_bulwark_tank_check as kit
import slab_works_seal as raster
import tess_harvester_islands as islands
import tess_harvester_maps_check as maps
import tess_harvester_states as states
import tess_palette as pal

STATES = {100: "harvester.glb", 60: "harvester-wear60.glb", 25: "harvester-wear25.glb", 0: "harvester-wreck.glb"}
BOX = (1.60, 1.10, 0.90)
UNDER = 0.95
BUDGET = 1300
GROUND_GAP = 0.15
SIDE_VOID_MIN = 0.10
SIDE_CELL = 0.01
TEAM_SHARE = (8.0, 12.0)
TEAM_SHARE_STATES = (100, 60)
NAMES = (
    "frame hopper header tines sling flap_L flap_R lid cab_shade cab engine load_50 load_100 ribbon_L1 ribbon_L2 ribbon_R1 ribbon_R2 "
    "wheel_FL wheel_FR wheel_ML wheel_MR wheel_BL wheel_BR"
).split()
ANCHORS = "anchor_dust_L anchor_dust_R anchor_exhaust anchor_intake smoke_engine smoke_hopper".split()
PREFIX = "harvester_"
HINGE_TOLERANCE = 0.01
ORIGIN_TOLERANCE = 0.002
PIVOT_ON_PART = 0.08
SURFACE_GRID = 8
BEAT_MIN_TIP = 0.06
SWEEP_STEPS = 9


class Report:
    def __init__(self):
        self.failed = False

    def __call__(self, label, ok):
        print(f"{'PASS' if ok else 'FAIL'} {label}")
        self.failed = self.failed or not ok


def node_name(name):
    return name if name.startswith(("anchor_", "smoke_")) else PREFIX + name


def present(glb, name):
    return glb.has(node_name(name))


def model_index(glb, name):
    return glb.named(node_name(name))


def asset_rules(glb, wear, report):
    tris = kit.check_asset_rules(glb, report)
    report(f"wear {wear}: tris {tris} <= {BUDGET}", tris <= BUDGET)
    return tris


def envelope(glb, wear, report):
    lo, hi = kit.model_bounds(glb)
    width, length, height = hi - lo
    over = any(v > b + 0.001 for v, b in zip((length, width, height), BOX))
    report(f"wear {wear}: bbox {length:.3f} x {width:.3f} x {height:.3f} never over {BOX}", not over)
    if wear == 100:
        report("wear 100 is at most 5% under the box", all(v >= UNDER * b for v, b in zip((length, width, height), BOX)))
    report(f"wear {wear}: base at ground ({lo[2]:.4f})", -0.001 < lo[2] < 0.05)
    return lo, hi


def node_set(glb, wear, report):
    gone = set(states.STATE[wear].get("gone", ()))
    expected = [n for n in NAMES if n not in gone]
    missing = [n for n in expected if not present(glb, n)]
    extra = [n for n in gone if present(glb, n)]
    report(f"wear {wear}: part nodes {len(expected)} present, gone ones absent (missing {missing}, extra {extra})", not missing and not extra)
    anchors = [a for a in ANCHORS if glb.has(a)]
    want = [a for a in ANCHORS if not a.startswith("smoke_") or states.STATE[wear].get("smoke")]
    report(f"wear {wear}: anchors {sorted(anchors)} == {sorted(want)}", sorted(anchors) == sorted(want))


def anchors_clear(glb, wear, report):
    solids = kit.static_solids(glb, set())
    bad = []
    for node in glb.nodes:
        name = node.get("name", "")
        if name.startswith(("anchor_", "smoke_")):
            point = glb.model_matrix(glb.named(name))[:3, 3][None]
            if kit.inside_solids(point, solids):
                bad.append(name)
    report(f"wear {wear}: anchors outside every mesh volume ({bad})", not bad)


def ground_gap(glb, wear, report):
    worst = (9.0, "")
    for index in glb.mesh_nodes():
        name = glb.nodes[index]["name"]
        if not name.startswith(PREFIX + "wheel_"):
            worst = min(worst, (float(glb.world_vertices(index)[:, 2].min()), name))
    report(f"wear {wear}: lowest non-wheel node {worst[1]} at z {worst[0]:.3f} >= {GROUND_GAP} (T4)", worst[0] >= GROUND_GAP - 0.001)


def side_void(glb, report):
    tris = np.concatenate([kit.world_triangles(glb, i) for i in glb.mesh_nodes()])
    flat = np.stack([tris[..., 1], tris[..., 2], tris[..., 0]], axis=-1)
    lo, hi = flat[..., :2].reshape(-1, 2).min(axis=0), flat[..., :2].reshape(-1, 2).max(axis=0)
    shape = (int(np.ceil((hi[1] - lo[1]) / SIDE_CELL)) + 1, int(np.ceil((hi[0] - lo[0]) / SIDE_CELL)) + 1)
    covered = np.zeros(shape, bool)
    for tri in flat:
        hit = raster.covered_pixels(tri, lo, shape, SIDE_CELL)
        if hit is not None:
            covered[hit[0], hit[1]] = True
    void = 1.0 - covered.sum() / covered.size
    report(f"wear 100: side view void {100 * void:.1f}% of the bounding rectangle >= {100 * SIDE_VOID_MIN:.0f}% (T2)", void >= SIDE_VOID_MIN)


def local_pose(glb, name):
    index = model_index(glb, name)
    parent = glb.parent.get(index)
    world = glb.model_matrix(index)
    return world if parent is None else np.linalg.inv(glb.model_matrix(parent)) @ world


def angle_about(matrix, axis):
    rotation = matrix[:3, :3]
    cosine = np.clip((np.trace(rotation) - 1) / 2, -1, 1)
    spin = np.array([rotation[2, 1] - rotation[1, 2], rotation[0, 2] - rotation[2, 0], rotation[1, 0] - rotation[0, 1]])
    signed = np.degrees(np.arctan2(np.linalg.norm(spin) / 2, cosine))
    return signed if spin @ np.asarray(axis) >= 0 else -signed


def distance_to_surface(glb, index, point):
    """Distance from `point` to the nearest of a grid of points sampled over every triangle of the node."""
    a, b, c = (t[:, None, :] for t in np.moveaxis(kit.world_triangles(glb, index), 1, 0))
    weights = np.array([(i / SURFACE_GRID, j / SURFACE_GRID) for i in range(SURFACE_GRID + 1) for j in range(SURFACE_GRID + 1 - i)])
    samples = a + (b - a) * weights[None, :, 0:1] + (c - a) * weights[None, :, 1:2]
    return float(np.linalg.norm(samples.reshape(-1, 3) - point, axis=1).min())


def carried_by_parent(glb, rest, index, rest_point):
    """Where a point of the rest pose goes when the node's parent moves as it does in this state."""
    parent = glb.parent.get(index)
    if parent is None:
        return rest_point
    name = glb.nodes[parent]["name"]
    moved = glb.model_matrix(parent) @ np.linalg.inv(rest.model_matrix(rest.named(name)))
    return moved[:3, :3] @ rest_point + moved[:3, 3]


def pivots(glb, rest, wear, report):
    problems = []
    for name, (pivot, axis) in states.HINGES.items():
        if not present(glb, name):
            continue
        origin = glb.model_matrix(model_index(glb, name))[:3, 3]
        rest_origin = rest.model_matrix(model_index(rest, name))[:3, 3]
        carried = carried_by_parent(glb, rest, model_index(glb, name), rest_origin)
        if np.linalg.norm(origin - carried) > ORIGIN_TOLERANCE:
            problems.append(f"{name} origin {np.round(origin, 3)} not on its joint {np.round(carried, 3)}")
        if np.linalg.norm(rest_origin - np.array(pivot)) > ORIGIN_TOLERANCE:
            problems.append(f"{name} rest origin {np.round(rest_origin, 3)} != pivot {pivot}")
        turned = angle_about(local_pose(glb, name), axis)
        declared = states.STATE[wear].get("hinge", {}).get(name, 0.0)
        if abs(turned - declared) > HINGE_TOLERANCE * max(1.0, abs(declared)):
            problems.append(f"{name} turns {turned:.2f} deg, state says {declared}")
        nearest = distance_to_surface(rest, model_index(rest, name), np.array(pivot))
        if nearest > PIVOT_ON_PART:
            problems.append(f"{name} pivot is {nearest:.3f} from its geometry")
    report(f"wear {wear}: hinge pivots on their joints, carried by parents, angle as declared ({problems})", not problems)


def children_follow(glb, rest, wear, report):
    problems = []
    for name in states.PARENT:
        if not (present(glb, name) and present(rest, name)) or name in states.HINGES:
            continue
        origin = glb.model_matrix(model_index(glb, name))[:3, 3]
        expected = carried_by_parent(glb, rest, model_index(glb, name), rest.model_matrix(model_index(rest, name))[:3, 3])
        turned = abs(angle_about(local_pose(glb, name), (1.0, 0.0, 0.0)))
        if np.linalg.norm(origin - expected) > ORIGIN_TOLERANCE or turned > HINGE_TOLERANCE:
            problems.append(name)
    report(f"wear {wear}: child parts (sling, flaps, tines, heaps, ribbons) ride rigidly with their parent ({problems})", not problems)


def anchors_follow(glb, rest, wear, report):
    problems = []
    for name in ANCHORS:
        if not (glb.has(name) and rest.has(name)):
            continue
        expected = carried_by_parent(glb, rest, glb.named(name), rest.model_matrix(rest.named(name))[:3, 3])
        if np.linalg.norm(glb.model_matrix(glb.named(name))[:3, 3] - expected) > ORIGIN_TOLERANCE:
            problems.append(name)
    report(f"wear {wear}: anchors ride with their host part ({problems})", not problems)


def moving_group(glb, name):
    """The node of `name` and every mesh node below it."""
    index = model_index(glb, name)
    return [index] + [i for i in glb.descendants(index) if "mesh" in glb.nodes[i]]


def tip_travel(glb, name, degrees):
    pivot, axis = states.HINGES[name]
    points = np.concatenate([glb.world_vertices(i) for i in moving_group(glb, name)])
    turned = kit.transform_points(kit.rotation_about(np.array(axis), np.array(pivot), degrees), points)
    return float(np.linalg.norm(turned - points, axis=1).max())


def beats(glb, report):
    for label, beat in (("header_shudder", "header"), ("shade_swing", "cab_shade")):
        degrees = max(abs(v) for v in states.BEATS[label]["range"])
        tip = tip_travel(glb, beat, degrees)
        report(f"wear 100: {label} {degrees} deg moves the tip {tip:.3f} tile >= {BEAT_MIN_TIP} (T6)", tip >= BEAT_MIN_TIP)
    rise = states.BEATS["sling_rise"]
    report(f"wear 100: sling rises {rise['per_step']} per step, {rise['per_step'] * rise['steps']:.2f} over the fill", rise["per_step"] >= BEAT_MIN_TIP)


def new_collisions(glb, moving, transforms, rest_hits, solids):
    worst = (0, 0.0)
    cloud = np.concatenate([glb.world_vertices(i) for i in moving])
    for key, matrix in transforms:
        inside = kit.inside_solids(kit.transform_points(matrix, cloud), solids)
        if inside - rest_hits > worst[0]:
            worst = (inside - rest_hits, key)
    return worst


def sweep(glb, report, label, transforms, part):
    indices = moving_group(glb, part)
    solids = kit.static_solids(glb, set(indices))
    cloud = np.concatenate([glb.world_vertices(i) for i in indices])
    rest_hits = kit.inside_solids(cloud, solids)
    worst = new_collisions(glb, indices, transforms, rest_hits, solids)
    report(f"wear 100: {label}: worst {worst[0]} new vertices inside other parts (at {worst[1]})", worst[0] == 0)


def rotation_steps(name, low, high):
    pivot, axis = states.HINGES[name]
    steps = np.linspace(low, high, SWEEP_STEPS)
    return [(round(float(d), 1), kit.rotation_about(np.array(axis), np.array(pivot), d)) for d in steps]


def rise_steps(per_step, steps):
    out = []
    for step in range(steps + 1):
        matrix = np.eye(4)
        matrix[2, 3] = per_step * step
        out.append((f"rise {per_step * step:.2f}", matrix))
    return out


def clearances(glb, report):
    for label, part in (("header_shudder", "header"), ("shade_swing", "cab_shade")):
        low, high = states.BEATS[label]["range"]
        sweep(glb, report, f"{label} {low}..{high} deg", rotation_steps(part, low, high), part)
    rise = states.BEATS["sling_rise"]
    sweep(glb, report, "sling and heaps rising over the fill", rise_steps(rise["per_step"], rise["steps"]), "sling")


def team_pixels(glb, wear, report):
    shares, _ = kit.team_shares(glb)
    rear = 100 * shares[0][0] / max(1, shares[0][1])
    mean = 100 * sum(t / max(1, s) for t, s in shares.values()) / len(shares)
    ok = all(TEAM_SHARE[0] <= v <= TEAM_SHARE[1] for v in (rear, mean))
    report(f"wear {wear}: TEAM pixel share at the RTS camera rear {rear:.1f}% and 8-azimuth mean {mean:.1f}% in {TEAM_SHARE}", ok)


def team_islands(glb, wear, report):
    found = islands.team_islands(glb)
    small = [i for i in found if i.longest < 0.25 or i.second < 0.10]
    report(f"wear {wear}: TEAM islands {len(found)} <= 3 (mirrored sets as one), each >= 0.25 across and >= 0.10 wide ({[i.describe() for i in found]})", len(found) <= 3 and not small)


def colour_rules(glb, wear, report):
    sand, mean = maps.canvas_distances(glb)
    report(f"wear {wear}: canvas albedo mean {np.round(mean, 3)} CIEDE2000 to sand {', '.join(f'{v:.1f}' for v in sand.values())} >= {pal.SAND_DELTA_E_MIN}", min(sand.values()) >= pal.SAND_DELTA_E_MIN)
    image = maps.Maps(glb).base_colour()
    report(f"wear {wear}: baked base colour has {maps.amber_pixels(image)} amber pixels", maps.amber_pixels(image) == 0)
    lum, low, high, spread = maps.team_grey(glb)
    report(f"wear {wear}: TEAM albedo (linear) luminance mean {lum:.3f}, p1 {low:.3f}, p99 {high:.3f}, channel spread {spread:.3f}", abs(lum - pal.TEAM_GREY) <= maps.TEAM_GREY_MEAN and low >= maps.TEAM_GREY[0] - 0.05 and high <= maps.TEAM_GREY[1] + 0.05 and spread < 0.03)
    problems = maps.wear_problems(glb, wear)
    report(f"wear {wear}: wear G bands {problems}", not problems)


def monotonic(models, report):
    for problem in states.regressions() + states.dead_entries():
        report(f"damage data: {problem}", False)
    report("damage data: gone, angles, shifts and holes only grow", not (states.regressions() or states.dead_entries()))
    counts = {wear: sum(m.doc["accessors"][p["indices"]]["count"] // 3 for mesh in m.doc["meshes"] for p in mesh["primitives"]) for wear, m in models.items()}
    report(f"triangles fall with damage {counts}", counts[100] >= counts[60] >= counts[25] >= counts[0])
    nodes = {wear: {n["name"] for n in m.nodes if n["name"].startswith(PREFIX)} for wear, m in models.items()}
    report("a part that is gone stays gone", nodes[100] >= nodes[60] >= nodes[25] >= nodes[0])
    means = {wear: maps.corner_wear(m)[0] for wear, m in models.items()}
    report(f"wear G mean rises with damage {({w: round(v, 3) for w, v in means.items()})}", means[100] < means[60] < means[25] < means[0])


def check_state(glb, rest, wear, report):
    asset_rules(glb, wear, report)
    envelope(glb, wear, report)
    node_set(glb, wear, report)
    anchors_clear(glb, wear, report)
    ground_gap(glb, wear, report)
    pivots(glb, rest, wear, report)
    anchors_follow(glb, rest, wear, report)
    children_follow(glb, rest, wear, report)
    team_islands(glb, wear, report)
    colour_rules(glb, wear, report)
    if wear in TEAM_SHARE_STATES:
        team_pixels(glb, wear, report)


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "..", "public", "models", "tessarine", "units")
    report = Report()
    models = {wear: kit.Glb(os.path.join(folder, name)) for wear, name in STATES.items()}
    for wear, glb in models.items():
        check_state(glb, models[100], wear, report)
    side_void(models[100], report)
    beats(models[100], report)
    clearances(models[100], report)
    monotonic(models, report)
    sys.exit(1 if report.failed else 0)


if __name__ == "__main__":
    main()
