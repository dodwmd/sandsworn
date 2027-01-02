"""Check the four exported Tessarine artillery GLBs against the asset rules and chapter 11.

python3 tess_artillery_check.py [models_dir]     (default public/models/tessarine/units)
Prints PASS or FAIL per rule and exits non-zero on any failure. The seal sweep is tess_artillery_seal.py; determinism, clean rebuild and
the perturbed-UV rejection are in tess_artillery_rebuild.sh and tess_artillery_uv_check.py. Model axes: x right, y forward, z up, in tiles.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import meridian_bulwark_tank_check as kit
import tess_harvester_contact_check as contact
import tess_lifter_bands as bands
import tess_lifter_check as lifter
import tess_lifter_salt as salt
import tess_harvester_maps_check as maps
import tess_palette as pal
import tess_artillery_contact_check as artillery_contact
import tess_artillery_hidden_check as hidden
import tess_artillery_maps_check as artillery_maps
import tess_artillery_pose_check as poses
import tess_artillery_side_check as side
import tess_artillery_states as states
import tess_artillery_value_check as value

STATES = {100: "artillery.glb", 60: "artillery-wear60.glb", 25: "artillery-wear25.glb", 0: "artillery-wreck.glb"}
BOX = (1.60, 0.90, 0.75)
UNDER = 0.95
BUDGET = 1500
GROUND_GAP = 0.15
SIDE_VOID_MIN = 0.10
TEAM_SHARE = (7.0, 11.0)
TEAM_MEAN_TARGET = 9.0
PALETTE_DELTA_E_MAX = 3.0
VALUE_STATES = (100, 60)
INFO_VALUE_STATES = (25,)
NAMES = tuple(dict.fromkeys(["hull", *states.PARENT]))
BEAT_MIN_TIP = 0.06
MEMBER_DIAMETER_MIN = 0.15
TEAM_ISLAND_MIN = 0.25
SAG_RANGE = (0.08, 0.15)
CLOTH_THICKNESS = 0.045
SAG_TOLERANCE = 0.012


class Report:
    def __init__(self):
        self.failed = False

    def __call__(self, label, ok):
        print(f"{'PASS' if ok else 'FAIL'} {label}")
        self.failed = self.failed or not ok


def node_set(glb, wear, report):
    gone = set(states.STATE[wear].get("gone", ()))
    expected = [n for n in NAMES if n not in gone]
    missing = [n for n in expected if not poses.has(glb, n)]
    extra = [n for n in gone if poses.has(glb, n)]
    report(f"wear {wear}: part nodes {len(expected)} present, gone ones absent (missing {missing}, extra {extra})", not missing and not extra)
    want = [a for a in states.ANCHORS if not a.startswith("smoke_") or states.STATE[wear].get("smoke")]
    found = [a for a in states.ANCHORS if glb.has(a)]
    report(f"wear {wear}: anchors {sorted(found)} == {sorted(want)}", sorted(found) == sorted(want))


def envelope(glb, wear, report):
    lo, hi = kit.model_bounds(glb)
    width, length, height = hi - lo
    over = any(v > b + 0.001 for v, b in zip((length, width, height), BOX))
    report(f"wear {wear}: bbox {length:.3f} x {width:.3f} x {height:.3f} never over {BOX}", not over)
    if wear == 100:
        report("wear 100 is at most 5% under the box", all(v >= UNDER * b for v, b in zip((length, width, height), BOX)))
    report(f"wear {wear}: base at ground ({lo[2]:.4f})", -0.001 < lo[2] < 0.05)


def anchors_clear(glb, wear, report):
    solids = kit.static_solids(glb, set())
    bad = [n["name"] for n in glb.nodes if n.get("name", "").startswith(("anchor_", "smoke_")) and kit.inside_solids(glb.model_matrix(glb.named(n["name"]))[:3, 3][None], solids)]
    report(f"wear {wear}: anchors outside every mesh volume ({bad})", not bad)


def stance(glb, wear, report):
    worst = min((float(glb.world_vertices(i)[:, 2].min()), glb.nodes[i]["name"]) for i in glb.mesh_nodes() if not glb.nodes[i]["name"].startswith(side.TRACK_PREFIX))
    report(f"wear {wear}: lowest non-bogie node {worst[1]} at z {worst[0]:.3f} >= {GROUND_GAP} (T4)", worst[0] >= GROUND_GAP - 0.001)
    total, enclosed, under = side.side_void(glb)
    report(f"wear {wear}: T2 side-view void {100 * total:.1f}% of the bounding rectangle (enclosed {100 * enclosed:.1f}% + under the chassis {100 * under:.1f}%) >= {100 * SIDE_VOID_MIN:.0f}%", total >= SIDE_VOID_MIN)


def contacts(glb, wear, report):
    parts = contact.part_triangles(glb)
    floating = contact.floating_pieces(parts)
    report(f"wear {wear}: every welded piece reaches the ground through contacts of at most {contact.CONTACT} tile (floating {floating})", not floating)
    off = artillery_contact.tracks_off_ground(parts)
    report(f"wear {wear}: every bogie stands on the ground (off {off})", not off)
    for label, pieces in artillery_contact.posed_floating(glb, parts).items():
        report(f"wear {wear}: {label}: every welded piece still reaches the ground (floating {pieces})", not pieces)
    for beat, problems in artillery_contact.beat_problems(glb, parts).items():
        report(f"wear {wear}: {beat} crosses no static part, at rest or in any pose ({problems})", not problems)


def nodes_follow(glb, rest, wear, report):
    hinges, follows = poses.hinge_problems(glb, rest, wear), poses.follow_problems(glb, rest, wear)
    report(f"wear {wear}: hinge pivots on their joints, carried by parents, angle as declared ({hinges})", not hinges)
    report(f"wear {wear}: parts and anchors ride with their parents by the declared offset only ({follows})", not follows)


def beats(glb, report):
    for label, (name, pose_list) in artillery_contact.beat_poses(glb).items():
        tip = artillery_contact.tip_travel(glb, name, pose_list)
        report(f"wear 100: {label} moves the tip {tip:.3f} tile >= {BEAT_MIN_TIP} (T6)", tip >= BEAT_MIN_TIP)


def team_pixels(glb, wear, report):
    shares, _ = kit.team_shares(glb)
    rear = 100 * shares[0][0] / max(1, shares[0][1])
    mean = 100 * sum(t / max(1, s) for t, s in shares.values()) / len(shares)
    lowest = min(100 * t / max(1, s) for t, s in shares.values())
    ok = all(TEAM_SHARE[0] <= v <= TEAM_SHARE[1] for v in (rear, mean)) and mean >= TEAM_MEAN_TARGET
    report(f"wear {wear}: TEAM pixel share at the RTS camera rear {rear:.1f}% and 8-azimuth mean {mean:.1f}% (lowest azimuth {lowest:.1f}%) in {TEAM_SHARE}, mean at least {TEAM_MEAN_TARGET}", ok)


def team_islands(glb, wear, report):
    found = lifter.mirrored_sets(glb)
    detail = [i.describe() for i in found]
    if wear == 0:
        report(f"wear 0: TEAM stubs {len(found)} <= 3 ({detail})", len(found) <= 3)
        return
    small = [i.describe() for i in found if min(i.longest, i.second) < TEAM_ISLAND_MIN]
    report(f"wear {wear}: TEAM islands {len(found)} <= 3 (mirrored sets as one), each >= {TEAM_ISLAND_MIN} across in both extents ({detail}; too small {small})", len(found) <= 3 and not small)
    thin = bands.band_problems(glb)
    report(f"wear {wear}: every TEAM band is at least {bands.BAND_MIN_WIDTH} wide and {bands.BAND_MIN_LENGTH} long by area and boundary, not bounding box ({thin})", not thin)


def colour_rules(glb, wear, report):
    sand, palette, mean = artillery_maps.canvas_distances(glb)
    report(f"wear {wear}: canvas albedo mean {np.round(mean, 3)} CIEDE2000 to sand {', '.join(f'{v:.1f}' for v in sand.values())} >= {pal.SAND_DELTA_E_MIN}", wear == 0 or min(sand.values()) >= pal.SAND_DELTA_E_MIN)
    if wear in VALUE_STATES:
        report(f"wear {wear}: canvas albedo mean CIEDE2000 {palette:.2f} from the palette canvas <= {PALETTE_DELTA_E_MAX} (section 3)", palette <= PALETTE_DELTA_E_MAX)
    report(f"wear {wear}: baked base colour has {artillery_maps.amber_count(glb)} amber pixels", artillery_maps.amber_count(glb) == 0)
    team = maps.team_grey_problems(glb, wear)
    report(f"wear {wear}: TEAM albedo is neutral grey in its band ({team})", not team)
    if wear == 0:
        scorched = artillery_maps.wreck_cloth_problems(glb)
        report(f"wear 0: every untagged cloth texel at the wreck is scorched ({scorched})", not scorched)
    problems = maps.wear_problems(glb, wear)
    report(f"wear {wear}: wear G bands {problems}", not problems)


def value_split(glb, wear, report):
    for count_team in (True, False):
        light, mid, dark = value.surface_shares(glb, count_team)
        label = "with TEAM" if count_team else "without TEAM"
        report(f"wear {wear}: pre-AO surface {label}: {100 * light:.1f}% at luminance >= {value.LIGHT_MIN} (>= {100 * value.LIGHT_SHARE_MIN:.0f}%), {100 * mid:.1f}% in {value.MID} (<= {100 * value.MID_SHARE_MAX:.0f}%), {100 * dark:.1f}% under {value.DARK_MAX}", light >= value.LIGHT_SHARE_MIN and mid <= value.MID_SHARE_MAX)
    light, mid, dark = value.camera_shares(glb)
    report(f"wear {wear}: pre-AO RTS pixels {100 * light:.1f}% light, {100 * mid:.1f}% mid, {100 * dark:.1f}% dark (mean of 8 azimuths)", light >= value.LIGHT_SHARE_MIN and mid <= value.MID_SHARE_MAX)
    frame = value.mean_luminance(glb, [states.PREFIX + "hull"])
    report(f"wear {wear}: frame tubes mean pre-AO luminance {frame:.3f} < {value.DARK_MAX}", frame < value.DARK_MAX)


def salt_share(glb, wear, report):
    for weighting, share in salt.salt_shares(glb).items():
        report(f"wear {wear}: salt white is {100 * share:.1f}% of the {weighting} (seam tape and hatch numerals only, <= {100 * salt.SALT_SHARE_MAX:.0f}%)", share <= salt.SALT_SHARE_MAX)


def hidden_patch(glb, wear, report):
    area = hidden.hidden_visible_area(glb)
    report(f"wear {wear}: hidden-patch faces show {area:.5f} tile^2 to the camera (must be 0)", area <= hidden.AREA_MAX)


def value_info(glb, wear):
    """Printed, not gated: which wear states carry the value split is an open owner question."""
    for count_team in (True, False):
        light, mid, dark = value.surface_shares(glb, count_team)
        print(f"INFO wear {wear}: pre-AO surface {'with' if count_team else 'without'} TEAM: {100 * light:.1f}% light, {100 * mid:.1f}% mid, {100 * dark:.1f}% dark")
    light, mid, dark = value.camera_shares(glb)
    print(f"INFO wear {wear}: pre-AO RTS pixels {100 * light:.1f}% light, {100 * mid:.1f}% mid, {100 * dark:.1f}% dark")


def principal_extents(points):
    centred = points - points.mean(axis=0)
    _, _, axes = np.linalg.svd(centred, full_matrices=False)
    projected = centred @ axes.T
    return projected.max(axis=0) - projected.min(axis=0)


def bow_spans(glb):
    """{node: (bow span, sag)} of the cloth nodes: the longest in-plane extent and the extent across the plane less the slab thickness."""
    out = {}
    for name in states.CLOTH_NODES:
        points = glb.world_vertices(glb.named(states.PREFIX + name))
        if name == "apron":
            points = points[points[:, 2] < states.APRON_PIVOT[2] - states.TUBE_R]
        extents = principal_extents(points)
        out[name] = (float(extents[0]), float(extents[2]) - CLOTH_THICKNESS)
    return out


def bowed_cloth(glb, report):
    for name, (span, sag) in bow_spans(glb).items():
        ratio = sag / span
        report(f"wear 100: {name} bows {sag:.3f} over {span:.3f} = {100 * ratio:.1f}% (T3 {100 * SAG_RANGE[0]:.0f}-{100 * SAG_RANGE[1]:.0f}%)", SAG_RANGE[0] - SAG_TOLERANCE <= ratio <= SAG_RANGE[1] + SAG_TOLERANCE)


def member_extent(glb, node, start, end, radius):
    """Smallest perpendicular extent of the ring vertices of one member: the node's vertices at its radius from the axis, inside its length."""
    points = glb.world_vertices(glb.named(states.PREFIX + node))
    start, end = np.array(start), np.array(end)
    axis = (end - start) / np.linalg.norm(end - start)
    along, across = (points - start) @ axis, np.linalg.norm(np.cross(points - start, axis), axis=1)
    ring = points[(across > radius - 0.002) & (across < radius + 0.002) & (along > -0.001) & (along < np.linalg.norm(end - start) + 0.001)]
    return bands.tube_extent(ring), len(ring)


def members(glb, report):
    data = [name for name, (_, _, _, radius) in states.MEMBERS.items() if 2 * radius < MEMBER_DIAMETER_MIN]
    report(f"T1: {len(states.MEMBERS)} primary members <= 8 ({', '.join(states.MEMBERS)}), every radius at least {MEMBER_DIAMETER_MIN / 2} (thin {data})", not data and len(states.MEMBERS) <= 8)
    thin = []
    for name, (node, start, end, radius) in states.MEMBERS.items():
        extent, count = member_extent(glb, node, start, end, radius)
        if extent < bands.MEMBER_EXTENT_MIN or count < 16:
            thin.append(f"{name} {extent:.4f} ({count} ring vertices)")
    report(f"T1: member ring extents read from the GLB at least {bands.MEMBER_EXTENT_MIN:.4f} across the flats of the 8-sided low poly (thin {thin})", not thin)


def monotonic(models, report):
    for problem in states.regressions() + states.dead_entries():
        report(f"damage data: {problem}", False)
    report("damage data: gone, angles, shifts and holes only grow", not (states.regressions() or states.dead_entries()))
    counts = {wear: sum(m.doc["accessors"][p["indices"]]["count"] // 3 for mesh in m.doc["meshes"] for p in mesh["primitives"]) for wear, m in models.items()}
    report(f"triangles fall with damage {counts}", counts[100] >= counts[60] >= counts[25] >= counts[0])
    report(f"triangles within {BUDGET}", max(counts.values()) <= BUDGET)
    nodes = {wear: {n["name"] for n in m.nodes if n["name"].startswith(states.PREFIX)} for wear, m in models.items()}
    report("a part that is gone stays gone", nodes[100] >= nodes[60] >= nodes[25] >= nodes[0])
    means = {wear: maps.corner_wear(m)[0] for wear, m in models.items()}
    report(f"wear G mean rises with damage {({w: round(v, 3) for w, v in means.items()})}", means[100] < means[60] < means[25] < means[0])


def check_state(glb, rest, wear, report):
    kit.check_asset_rules(glb, report)
    envelope(glb, wear, report)
    node_set(glb, wear, report)
    anchors_clear(glb, wear, report)
    stance(glb, wear, report)
    nodes_follow(glb, rest, wear, report)
    team_islands(glb, wear, report)
    colour_rules(glb, wear, report)
    contacts(glb, wear, report)
    salt_share(glb, wear, report)
    hidden_patch(glb, wear, report)
    if wear in VALUE_STATES:
        team_pixels(glb, wear, report)
        value_split(glb, wear, report)
    if wear in INFO_VALUE_STATES:
        value_info(glb, wear)


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "..", "public", "models", "tessarine", "units")
    report = Report()
    models = {wear: kit.Glb(os.path.join(folder, name)) for wear, name in STATES.items()}
    for wear, glb in models.items():
        check_state(glb, models[100], wear, report)
    members(models[100], report)
    beats(models[100], report)
    bowed_cloth(models[100], report)
    monotonic(models, report)
    sys.exit(1 if report.failed else 0)


if __name__ == "__main__":
    main()
