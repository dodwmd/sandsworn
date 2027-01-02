"""Check the four exported Tessarine scout buggy GLBs against the asset rules and chapter 11.

python3 tess_buggy_check.py [models_dir]     (default public/models/tessarine/units)
Prints PASS or FAIL per rule and exits non-zero on any failure. The seal sweep is tess_buggy_seal.py; determinism, clean rebuild and
the perturbed-UV rejection are in tess_buggy_rebuild.sh and tess_buggy_uv_check.py. Model axes: x right, y forward, z up, in tiles.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import meridian_bulwark_tank_check as kit
import tess_buggy_contact_check as buggy_contact
import tess_buggy_maps_check as bmaps
import tess_buggy_side_check as side
import tess_buggy_states as states
import tess_buggy_value_check as value
import tess_buggy_wear as wearing
import tess_harvester_contact_check as contact
import tess_harvester_islands as islands
import tess_harvester_maps_check as maps
import tess_palette as pal

STATES = {100: "scout-buggy.glb", 60: "scout-buggy-wear60.glb", 25: "scout-buggy-wear25.glb", 0: "scout-buggy-wreck.glb"}
BOX = (1.00, 0.70, 0.55)
UNDER = 0.95
BUDGET = 1000
GROUND_GAP = 0.15
SIDE_VOID_MIN = 0.10
TEAM_SHARE = (10.0, 14.0)
ISLAND_MIN = (0.25, 0.10)
PALETTE_DELTA_E_MAX = 3.0
OPERATING = (100, 60, 25)
VALUE_GATED = (100, 60, 25)
TEAM_SHARE_STATES = (100, 60)
PREFIX = states.PREFIX
NAMES = tuple(dict.fromkeys([*states.PARENT, *(f"wheel_{tag}" for tag in states.WHEEL_AXLES), "body"]))
TEAM_NODES = ("cap_shade", "bonnet", "door_L", "door_R")
HINGE_TOLERANCE = 0.01
ORIGIN_TOLERANCE = 0.002
PIVOT_ON_PART = 0.08
SURFACE_GRID = 8
BEAT_MIN_TIP = 0.06
AXIS_TOLERANCE = 0.005
BARREL_START = 0.06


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


def envelope(glb, wear, report):
    lo, hi = kit.model_bounds(glb)
    width, length, height = hi - lo
    over = any(v > b + 0.001 for v, b in zip((length, width, height), BOX))
    report(f"wear {wear}: bbox {length:.3f} x {width:.3f} x {height:.3f} never over {BOX}", not over)
    if wear == 100:
        report("wear 100 is at most 5% under the box", all(v >= UNDER * b for v, b in zip((length, width, height), BOX)))
    report(f"wear {wear}: base at ground ({lo[2]:.4f})", -0.001 < lo[2] < 0.05)


def node_set(glb, wear, report):
    gone = set(states.STATE[wear].get("gone", ()))
    expected = [n for n in NAMES if n not in gone]
    missing = [n for n in expected if not present(glb, n)]
    extra = [n for n in gone if present(glb, n)]
    report(f"wear {wear}: part nodes {len(expected)} present, gone ones absent (missing {missing}, extra {extra})", not missing and not extra)
    anchors = [a for a in states.ANCHORS if glb.has(a)]
    want = [a for a in states.ANCHORS if not a.startswith("smoke_") or states.STATE[wear].get("smoke")]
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
        if not name.startswith(buggy_contact.WHEEL_PREFIX):
            worst = min(worst, (float(glb.world_vertices(index)[:, 2].min()), name))
    report(f"wear {wear}: lowest non-wheel node {worst[1]} at z {worst[0]:.3f} >= {GROUND_GAP} (T4)", worst[0] >= GROUND_GAP - 0.001)


def void(glb, wear, report):
    total, enclosed, under = side.side_void(glb)
    report(f"wear {wear}: T2 side-view void {100 * total:.1f}% of the bounding rectangle (enclosed {100 * enclosed:.1f}% + under the chassis {100 * under:.1f}%) >= {100 * SIDE_VOID_MIN:.0f}%", total >= SIDE_VOID_MIN)


def contacts(glb, wear, report):
    parts = contact.part_triangles(glb)
    floating = contact.floating_pieces(parts)
    report(f"wear {wear}: every welded piece reaches the ground through contacts of at most {contact.CONTACT} tile (floating {floating})", not floating)
    off = buggy_contact.wheels_off_ground(parts)
    report(f"wear {wear}: every wheel stands on the ground (off {off})", not off)
    if wear in OPERATING:
        for label, pieces in buggy_contact.posed_floating(glb, parts).items():
            report(f"wear {wear}: {label}: every welded piece still reaches the ground (floating {pieces})", not pieces)
        for beat, problems in buggy_contact.beat_problems(glb, parts).items():
            report(f"wear {wear}: {beat} crosses no static part over its whole range ({problems})", not problems)
        for wheel, problems in buggy_contact.wheel_spin_problems(glb, parts).items():
            report(f"wear {wear}: {wheel} turned a full turn crosses no other node ({problems})", not problems)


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


def origin(glb, name):
    return glb.model_matrix(model_index(glb, name))[:3, 3]


def pivots(glb, rest, wear, report):
    problems = []
    for name, (pivot, axis) in states.HINGES.items():
        if not present(glb, name):
            continue
        shift = np.array(states.STATE[wear].get("shift", {}).get(name, (0.0, 0.0, 0.0)))
        carried = carried_by_parent(glb, rest, model_index(glb, name), origin(rest, name) + shift)
        if np.linalg.norm(origin(glb, name) - carried) > ORIGIN_TOLERANCE:
            problems.append(f"{name} origin {np.round(origin(glb, name), 3)} not on its joint {np.round(carried, 3)}")
        if np.linalg.norm(origin(rest, name) - np.array(pivot)) > ORIGIN_TOLERANCE:
            problems.append(f"{name} rest origin {np.round(origin(rest, name), 3)} != pivot {pivot}")
        turned, declared = angle_about(local_pose(glb, name), axis), states.STATE[wear].get("hinge", {}).get(name, 0.0)
        if abs(turned - declared) > HINGE_TOLERANCE * max(1.0, abs(declared)):
            problems.append(f"{name} turns {turned:.2f} deg, state says {declared}")
        if distance_to_surface(rest, model_index(rest, name), np.array(pivot)) > PIVOT_ON_PART:
            problems.append(f"{name} pivot is {distance_to_surface(rest, model_index(rest, name), np.array(pivot)):.3f} from its geometry")
    report(f"wear {wear}: hinge pivots on their joints, carried by parents, angle as declared ({problems})", not problems)


def follows(glb, rest, wear, report):
    """Parts without a hinge keep their rotation and move by the declared offset only; their anchors ride with the host."""
    problems = []
    shifts = states.STATE[wear].get("shift", {})
    for name in [*states.PARENT, *(f"wheel_{tag}" for tag in states.WHEEL_AXLES)]:
        if not (present(glb, name) and present(rest, name)) or name in states.HINGES:
            continue
        expected = carried_by_parent(glb, rest, model_index(glb, name), origin(rest, name) + np.array(shifts.get(name, (0.0, 0.0, 0.0))))
        turned = max(abs(angle_about(local_pose(glb, name), axis)) for axis in np.eye(3))
        if np.linalg.norm(origin(glb, name) - expected) > ORIGIN_TOLERANCE or turned > HINGE_TOLERANCE:
            problems.append(name)
    for name in states.ANCHORS:
        if glb.has(name) and rest.has(name):
            expected = carried_by_parent(glb, rest, glb.named(name), rest.model_matrix(rest.named(name))[:3, 3])
            if np.linalg.norm(glb.model_matrix(glb.named(name))[:3, 3] - expected) > ORIGIN_TOLERANCE:
                problems.append(name)
    report(f"wear {wear}: unhinged parts keep their rotation and move by the declared offset, anchors ride with their host ({problems})", not problems)


def barrel_axis(glb, wear, report):
    """anchor_muzzle lies on the barrel axis, ahead of the tip, in the gun node's own frame (local +Y is the barrel)."""
    local = np.linalg.inv(glb.model_matrix(model_index(glb, "gun")))
    points = kit.transform_points(local, glb.world_vertices(model_index(glb, "gun")))
    barrel = points[points[:, 1] > BARREL_START]
    anchor = kit.transform_points(local, glb.model_matrix(glb.named("anchor_muzzle"))[:3, 3][None])[0]
    axis = barrel[:, [0, 2]].mean(axis=0)
    off = float(np.linalg.norm(anchor[[0, 2]] - axis))
    report(f"wear {wear}: anchor_muzzle {off:.4f} from the barrel axis, {anchor[1] - barrel[:, 1].max():.3f} ahead of the tip", off <= AXIS_TOLERANCE and anchor[1] >= barrel[:, 1].max())


def moving_group(glb, name):
    index = model_index(glb, name)
    return [index] + [i for i in glb.descendants(index) if "mesh" in glb.nodes[i]]


def tip_travel(glb, name, degrees):
    pivot, axis = states.HINGES[name]
    points = np.concatenate([glb.world_vertices(i) for i in moving_group(glb, name)])
    turned = kit.transform_points(kit.rotation_about(np.array(axis), np.array(pivot), degrees), points)
    return float(np.linalg.norm(turned - points, axis=1).max())


def beats(glb, report):
    degrees = max(abs(v) for v in states.BEATS["visor_flap"]["range"])
    tip = tip_travel(glb, "visor", degrees)
    report(f"wear 100: visor_flap {degrees} deg moves the tip {tip:.3f} tile >= {BEAT_MIN_TIP} (T6)", tip >= BEAT_MIN_TIP)
    recoil = states.BEATS["gun_recoil"]["travel"]
    report(f"wear 100: gun_recoil travels {recoil} tile >= {BEAT_MIN_TIP}", recoil >= BEAT_MIN_TIP)


def team_pixels(glb, wear, report):
    shares, _ = kit.team_shares(glb)
    rear = 100 * shares[0][0] / max(1, shares[0][1])
    mean = 100 * sum(t / max(1, s) for t, s in shares.values()) / len(shares)
    lowest = min(100 * t / max(1, s) for t, s in shares.values())
    ok = all(TEAM_SHARE[0] <= v <= TEAM_SHARE[1] for v in (rear, mean))
    report(f"wear {wear}: TEAM pixel share at the RTS camera rear {rear:.1f}% and 8-azimuth mean {mean:.1f}% (lowest azimuth {lowest:.1f}%) both in {TEAM_SHARE}", ok)


def team_islands(glb, wear, report):
    found = islands.team_islands(glb)
    small = [i for i in found if i.longest < ISLAND_MIN[0] or i.second < ISLAND_MIN[1]]
    report(f"wear {wear}: TEAM islands {len(found)} <= 3 (mirrored sets as one), each >= {ISLAND_MIN[0]} across and >= {ISLAND_MIN[1]} wide ({[i.describe() for i in found]})", len(found) <= 3 and not small)


def team_nodes(glb, wear, report):
    tagged = set()
    for index in glb.mesh_nodes():
        prim = glb.doc["meshes"][glb.nodes[index]["mesh"]]["primitives"][0]
        if (glb.accessor(prim["attributes"]["COLOR_0"])[:, 0] > 0.5).any():
            tagged.add(glb.nodes[index]["name"].removeprefix(PREFIX))
    report(f"wear {wear}: TEAM only on the bonnet, doors and cap shade, never on a tube, wheel or barrel ({sorted(tagged)})", tagged <= set(TEAM_NODES))


def wear_problems(glb, wear):
    plain, team = maps.corner_wear(glb)
    low, high = wearing.BANDS[wear]
    problems = []
    if not low <= plain <= high:
        problems.append(f"non-TEAM wear G mean {plain:.3f} outside {low:.2f}-{high:.2f}")
    if team is not None and plain - team < wearing.TEAM_DROP_MIN:
        problems.append(f"TEAM wear G {team:.3f} is only {plain - team:.3f} below the rest")
    return problems


def canvas_rules(glb, wear, report):
    sand, _, mean = bmaps.canvas_distances(glb, bmaps.CANVAS_NODES)
    report(f"wear {wear}: canvas albedo mean {np.round(mean, 3)} CIEDE2000 to sand {', '.join(f'{v:.1f}' for v in sand.values())} >= {pal.SAND_DELTA_E_MIN} (tyres included)", min(sand.values()) >= pal.SAND_DELTA_E_MIN)
    if wear in OPERATING[:2]:
        _, palette, flat = bmaps.canvas_distances(glb, bmaps.FLAT_CANVAS_NODES)
        report(f"wear {wear}: seat, floor and ribbon albedo mean {np.round(flat, 3)} CIEDE2000 {palette:.2f} from the palette canvas <= {PALETTE_DELTA_E_MAX} (section 3)", palette <= PALETTE_DELTA_E_MAX)


def colour_rules(glb, wear, report):
    if wear in OPERATING:
        canvas_rules(glb, wear, report)
    report(f"wear {wear}: baked base colour has {bmaps.amber_count(glb)} amber pixels", bmaps.amber_count(glb) == 0)
    team = maps.team_grey_problems(glb, wear)
    report(f"wear {wear}: TEAM albedo is neutral grey in its band ({team})", not team)
    if wear == 0:
        scorched = bmaps.wreck_cloth_problems(glb)
        report(f"wear 0: every untagged cloth texel at the wreck is at most {bmaps.WRECK_CLOTH_MAX} luminance ({scorched})", not scorched)
    problems = wear_problems(glb, wear)
    report(f"wear {wear}: wear G bands {problems}", not problems)


def value_split(glb, wear, report):
    problems = value.value_problems(glb, wear)
    report(f"wear {wear}: value split before AO on visible area and RTS pixels, TEAM counted and left out, salt white, frame ({problems})", not problems)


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
    follows(glb, rest, wear, report)
    barrel_axis(glb, wear, report)
    team_islands(glb, wear, report)
    team_nodes(glb, wear, report)
    colour_rules(glb, wear, report)
    contacts(glb, wear, report)
    if wear in OPERATING:
        void(glb, wear, report)
    if wear in TEAM_SHARE_STATES:
        team_pixels(glb, wear, report)
    if wear in VALUE_GATED:
        value_split(glb, wear, report)


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "..", "public", "models", "tessarine", "units")
    report = Report()
    models = {wear: kit.Glb(os.path.join(folder, name)) for wear, name in STATES.items()}
    for wear, glb in models.items():
        check_state(glb, models[100], wear, report)
    beats(models[100], report)
    monotonic(models, report)
    sys.exit(1 if report.failed else 0)


if __name__ == "__main__":
    main()
