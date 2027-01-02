"""Check the four exported Tessarine lifter GLBs against the asset rules and chapter 11.

python3 tess_lifter_check.py [models_dir]     (default public/models/tessarine/units)
Prints PASS or FAIL per rule and exits non-zero on any failure. The seal sweep is tess_lifter_seal.py; determinism, clean rebuild
and the perturbed-UV rejection are in tess_lifter_rebuild.sh and tess_lifter_uv_check.py. Model axes: x right, y forward, z up,
in tiles. Built on the harvester checks' generic helpers (Report, asset_rules, anchors_clear) and the lifter's own contact,
value, map, band (TEAM band width, frame member diameter) and salt modules.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import lifter_wear as wearing
import meridian_bulwark_tank_check as kit
import tess_harvester_check as shared
import tess_harvester_islands as islands
import tess_harvester_maps_check as harvester_maps
import tess_harvester_pixel_check as pixels
import tess_harvester_side_check as side
import tess_lifter_bands as bands
import tess_lifter_contact as contact
import tess_lifter_maps as maps
import tess_lifter_salt as salt
import tess_lifter_states as states
import tess_lifter_value as value
import tess_palette as pal

STATES = {100: "lifter.glb", 60: "lifter-wear60.glb", 25: "lifter-wear25.glb", 0: "lifter-wreck.glb"}
BOX = (1.40, 1.80, 0.50)
UNDER = 0.95
BELLY_GAP = 0.16
SIDE_VOID_MIN = 0.10
TEAM_SHARE = (10.0, 14.0)
TEAM_MEAN_TARGET = 12.0
TEAM_ISLAND_MIN = 0.25
PALETTE_DELTA_E_MAX = 3.0
OPERATING = (100, 60, 25)
VALUE_STATES = (100, 60)
RIVAL = os.path.join("meridian", "units", "lifter.glb")
PREFIX = contact.PREFIX
NAMES = (
    ["frame", "beam", "bar", "cradle", "net", "cab", "shade", "stern"]
    + [f"{kind}_{c}" for kind in ("guard", "lip", "rotor", "leg") for c in states.CORNERS]
)
ANCHORS = "anchor_dust_L anchor_dust_R anchor_hook smoke_engine smoke_rotor".split()
FRAME_NODES = ["frame", "beam", "bar", "cradle"] + [f"leg_{c}" for c in states.CORNERS]
BEAT_MIN_TIP = 0.06
SPIN_FRAME_DEGREES = states.BEATS["rotor_spin"]["degrees_per_second"] / 60.0
OFFSET_TOLERANCE = 0.002
Report = shared.Report


def node_name(name):
    return name if name.startswith(("anchor_", "smoke_")) else PREFIX + name


def envelope(glb, wear, report):
    lo, hi = kit.model_bounds(glb)
    width, length, height = hi - lo
    dims = (length, width, height)
    report(f"wear {wear}: bbox {length:.3f} x {width:.3f} x {height:.3f} never over {BOX}", not any(v > b + 0.001 for v, b in zip(dims, BOX)))
    if wear == 100:
        report("wear 100 is at most 5% under the box", all(v >= UNDER * b for v, b in zip(dims, BOX)))
    report(f"wear {wear}: pad soles at the ground ({lo[2]:.4f})", abs(lo[2]) < 0.001)
    report(f"wear {wear}: prow at +Y (frame spans y {lo[1]:.2f} to {hi[1]:.2f})", hi[1] > 0.6 and lo[1] < -0.6)


def node_set(glb, wear, report):
    gone = set(states.STATE[wear].get("gone", ()))
    expected = [n for n in NAMES if n not in gone]
    missing = [n for n in expected if not glb.has(node_name(n))]
    extra = [n for n in gone if glb.has(node_name(n))]
    report(f"wear {wear}: part nodes {len(expected)} present, gone ones absent (missing {missing}, extra {extra})", not missing and not extra)
    want = [a for a in ANCHORS if not a.startswith("smoke_") or states.STATE[wear].get("smoke")]
    have = [a for a in ANCHORS if glb.has(a)]
    report(f"wear {wear}: anchors {sorted(have)} == {sorted(want)}", sorted(have) == sorted(want))


def expected_shift(wear, name):
    """Cumulative node offset of a part: its own shift plus those of its parents."""
    total = np.array(states.shift_of(wear, name), float)
    parent = states.parents(wear).get(name)
    return total + expected_shift(wear, parent) if parent else total


def offsets(glb, rest, wear, report):
    """Every part moves by exactly its declared offset from the rest pose, its children and anchors with it, and turns by nothing."""
    problems = []
    hosts = dict(states.ANCHOR_HOSTS)
    for name in NAMES + ANCHORS:
        if not (glb.has(node_name(name)) and rest.has(node_name(name))):
            continue
        index, at_rest = glb.named(node_name(name)), rest.named(node_name(name))
        moved = glb.model_matrix(index)[:3, 3] - rest.model_matrix(at_rest)[:3, 3]
        host = hosts.get(name)
        want = expected_shift(wear, host) if host else expected_shift(wear, name)
        turned = np.abs(glb.model_matrix(index)[:3, :3] - rest.model_matrix(at_rest)[:3, :3]).max()
        if np.linalg.norm(moved - want) > OFFSET_TOLERANCE or turned > 1e-4:
            problems.append(f"{name} moved {np.round(moved, 3)} not {np.round(want, 3)}")
    report(f"wear {wear}: parts, children and anchors move by their declared offsets and turn by nothing ({problems})", not problems)


def belly(glb, wear, report):
    worst = (9.0, "")
    for index in glb.mesh_nodes():
        name = glb.nodes[index]["name"]
        if not name.startswith(PREFIX + "leg_"):
            worst = min(worst, (float(glb.world_vertices(index)[:, 2].min()), name))
    report(f"wear {wear}: lowest non-leg node {worst[1]} at z {worst[0]:.3f} >= {BELLY_GAP} (chapter 00 belly)", worst[0] >= BELLY_GAP - 0.001)


def contact_columns(glb, shape, lo):
    """Side-view columns between the outermost leg pads."""
    ys = np.concatenate([glb.world_vertices(glb.named(n))[:, 1] for n in contact.PADS if glb.has(n)])
    return max(int((ys.min() - lo[0]) / side.CELL), 0), min(int((ys.max() - lo[0]) / side.CELL), shape[1] - 1)


def void(glb, wear, report):
    groups = {i: side.side_triangles(glb, i) for i in glb.mesh_nodes()}
    every = np.concatenate(list(groups.values()))
    lo, hi = every[..., :2].reshape(-1, 2).min(axis=0), every[..., :2].reshape(-1, 2).max(axis=0)
    shape = (int(np.ceil((hi[1] - lo[1]) / side.CELL)) + 1, int(np.ceil((hi[0] - lo[0]) / side.CELL)) + 1)
    covered = side.rasterise(every, lo, shape)
    body = [t for i, t in groups.items() if not glb.nodes[i]["name"].startswith(PREFIX + "leg_")]
    enclosed = ~covered & ~side.border_background(covered)
    under = side.under_chassis(covered, side.rasterise(np.concatenate(body), lo, shape), contact_columns(glb, shape, lo))
    total, inside, below = (float(x.sum() / covered.size) for x in (enclosed | under, enclosed, under))
    report(f"wear {wear}: T2 side-view void {100 * total:.1f}% of the bounding rectangle (enclosed {100 * inside:.1f}% + under the chassis {100 * below:.1f}%) >= {100 * SIDE_VOID_MIN:.0f}%", total >= SIDE_VOID_MIN)


def contacts(glb, wear, report):
    parts = contact.part_triangles(glb)
    floating = contact.floating_pieces(parts)
    report(f"wear {wear}: every welded piece reaches the ground through contacts of at most {contact.base.CONTACT} tile (floating {floating})", not floating)
    off = contact.pads_off_ground(parts)
    report(f"wear {wear}: every leg pad sole stands on z 0 (off {off})", not off)
    if wear in OPERATING:
        for label, pieces in contact.posed_floating(glb, parts).items():
            report(f"wear {wear}: {label}: every welded piece still reaches the ground (floating {pieces})", not pieces)
        for beat, problems in contact.beat_problems(glb, parts).items():
            report(f"wear {wear}: {beat} crosses no static part, at rest or in any pose ({problems})", not problems)


def tip_travel(glb, name, axis, degrees):
    """Largest distance a vertex of the node group moves when it turns by `degrees` about the node origin."""
    index = glb.named(PREFIX + name)
    points = np.concatenate([glb.world_vertices(i) for i in [index] + [d for d in glb.descendants(index) if "mesh" in glb.nodes[d]]])
    matrix = kit.rotation_about(np.asarray(axis, float), glb.model_matrix(index)[:3, 3], degrees)
    return float(np.linalg.norm(kit.transform_points(matrix, points) - points, axis=1).max())


def beats(glb, report):
    for corner in states.CORNERS:
        tip = tip_travel(glb, f"rotor_{corner}", (0.0, 0.0, 1.0), SPIN_FRAME_DEGREES)
        report(f"wear 100: rotor_{corner} moves its tip {tip:.3f} tile per 60 Hz frame at 1800 deg/s >= {BEAT_MIN_TIP} (T6)", tip >= BEAT_MIN_TIP)
    sway = states.BEATS["net_sway"]
    tip = tip_travel(glb, "cradle", sway["axis"], max(abs(v) for v in sway["range"]))
    report(f"wear 100: net_sway {max(abs(v) for v in sway['range'])} deg moves the tip {tip:.3f} tile >= {BEAT_MIN_TIP} (T6)", tip >= BEAT_MIN_TIP)


def team_pixels(glb, wear, report):
    shares, _ = kit.team_shares(glb)
    rear = 100 * shares[0][0] / max(1, shares[0][1])
    mean = 100 * sum(t / max(1, s) for t, s in shares.values()) / len(shares)
    lowest = min(100 * t / max(1, s) for t, s in shares.values())
    ok = all(TEAM_SHARE[0] <= v <= TEAM_SHARE[1] for v in (rear, mean))
    report(f"wear {wear}: TEAM pixel share at the RTS camera rear {rear:.1f}% and 8-azimuth mean {mean:.1f}% (lowest azimuth {lowest:.1f}%) in {TEAM_SHARE}", ok)


def mirrored_sets(glb):
    """TEAM islands with each mirror pair (opposite x, same y, same size) merged into one set; a dropped guard stays in its pair."""
    triangles = islands.team_triangles(glb)
    sets = {}
    for members in islands.components(triangles):
        island = islands.island_of(triangles[members])
        sets.setdefault((round(abs(island.centre[0]), 1), round(island.centre[1], 1), island.count), island)
    return list(sets.values())


def team_islands(glb, wear, report):
    found = mirrored_sets(glb)
    small = [i.describe() for i in found if min(i.longest, i.second) < TEAM_ISLAND_MIN]
    detail = [i.describe() for i in found]
    if wear == 0:
        report(f"wear 0: TEAM stubs {len(found)} <= 3 ({detail})", len(found) <= 3)
        return
    report(f"wear {wear}: TEAM islands {len(found)} <= 3 (mirrored sets as one), each >= {TEAM_ISLAND_MIN} across in both extents ({detail}; too small {small})", len(found) <= 3 and not small)
    thin = bands.band_problems(glb)
    report(f"wear {wear}: every TEAM band is at least {bands.BAND_MIN_WIDTH} wide and {bands.BAND_MIN_LENGTH} long by area and boundary, not bounding box ({thin})", not thin)


def members(glb, wear, report):
    thin = bands.member_problems(glb, [PREFIX + n for n in FRAME_NODES])
    report(f"wear {wear}: frame members at least {bands.MEMBER_DIAMETER_MIN} across ({bands.MEMBER_EXTENT_MIN:.4f} across the flats of the 5-sided low poly; thin {thin})", not thin)


def salt_share(glb, wear, report):
    shares = salt.salt_shares(glb)
    detail = ", ".join(f"{label} {100 * share:.2f}%" for label, share in shares.items())
    report(f"wear {wear}: salt white before AO, TEAM excluded, at most {100 * salt.SALT_SHARE_MAX:.0f}% ({detail})", not salt.salt_problems(shares))


def damage_counts(report):
    fans, stubs = states.SCORCH_FANS, {wear: sum(len(v) for v in states.STATE[wear].get("blades", {}).values()) for wear in states.ORDER}
    report(f"damage rows: wear 60 has {len(fans[60])} scorch fans (2 to 3), wear 25 has {stubs[25]} blade stub (one), wear 60 has {stubs[60]}", 2 <= len(fans[60]) <= 3 and stubs[25] == 1 and stubs[60] == 0)


def colour_rules(glb, wear, report):
    sand, palette, mean = maps.canvas_distances(glb)
    report(f"wear {wear}: canvas albedo mean {np.round(mean, 3)} CIEDE2000 to sand {', '.join(f'{v:.1f}' for v in sand.values())} >= {pal.SAND_DELTA_E_MIN}", wear == 0 or min(sand.values()) >= pal.SAND_DELTA_E_MIN)
    if wear in VALUE_STATES:
        report(f"wear {wear}: canvas albedo mean CIEDE2000 {palette:.2f} from the palette canvas <= {PALETTE_DELTA_E_MAX} (section 3)", palette <= PALETTE_DELTA_E_MAX)
    image = harvester_maps.Maps(glb).base_colour()
    report(f"wear {wear}: baked base colour has {maps.amber_pixels(image)} amber pixels", maps.amber_pixels(image) == 0)
    team = maps.team_grey_problems(glb, wear)
    report(f"wear {wear}: TEAM albedo is neutral grey in its band ({team})", not team)
    if wear == 0:
        scorched = maps.wreck_cloth_problems(glb)
        report(f"wear 0: every untagged cloth texel at the wreck is scorched ({scorched})", not scorched)
    problems = maps.wear_problems(glb, wear)
    report(f"wear {wear}: wear G bands {problems}", not problems)


def value_split(glb, wear, report):
    for reading, (light, mid, dark) in value.area_shares(glb).items():
        ok = light >= value.LIGHT_SHARE_MIN and mid <= value.MID_SHARE_MAX
        report(f"wear {wear}: before AO, {reading}: {100 * light:.1f}% of the visible surface at luminance >= {value.LIGHT_MIN} (>= {100 * value.LIGHT_SHARE_MIN:.0f}%), {100 * mid:.1f}% in {value.MID} (<= {100 * value.MID_SHARE_MAX:.0f}%), {100 * dark:.1f}% under {value.DARK_MAX}", ok)
    frame = value.node_mean_luminance(glb, [PREFIX + n for n in FRAME_NODES])
    report(f"wear {wear}: frame nodes mean luminance {frame:.3f} before AO < {value.DARK_MAX}", frame < value.DARK_MAX)


def rts_pixels(glb, rival, report):
    own, theirs = pixels.mean_shares(pixels.pixel_shares(glb)), pixels.mean_shares(pixels.pixel_shares(rival))
    report(f"wear 100: RTS pixels under luminance {value.DARK_MAX}: {100 * own[1]:.1f}% against {100 * theirs[1]:.1f}% on the Meridian lifter, light {100 * own[0]:.1f}% against {100 * theirs[0]:.1f}% (shipped base, AO in)", own[0] > theirs[0])


def monotonic(models, report):
    problems = states.regressions() + states.dead_entries()
    for problem in problems:
        report(f"damage data: {problem}", False)
    report("damage data: gone, offsets, holes, blade stubs and TEAM stubs only grow", not problems)
    counts = {wear: sum(m.doc["accessors"][p["indices"]]["count"] // 3 for mesh in m.doc["meshes"] for p in mesh["primitives"]) for wear, m in models.items()}
    report(f"triangles fall with damage {counts}", counts[100] >= counts[60] >= counts[25] >= counts[0])
    nodes = {wear: {n["name"] for n in m.nodes if n["name"].startswith(PREFIX)} for wear, m in models.items()}
    report("a part that is gone stays gone", nodes[100] >= nodes[60] >= nodes[25] >= nodes[0])
    means = maps.mean_wear_by_state(models)
    report(f"wear G mean rises with damage {means} (bands {wearing.BANDS})", means[100] < means[60] < means[25] < means[0])


def check_state(glb, rest, wear, report):
    shared.asset_rules(glb, wear, report)
    envelope(glb, wear, report)
    node_set(glb, wear, report)
    shared.anchors_clear(glb, wear, report)
    offsets(glb, rest, wear, report)
    belly(glb, wear, report)
    team_islands(glb, wear, report)
    members(glb, wear, report)
    colour_rules(glb, wear, report)
    void(glb, wear, report)
    contacts(glb, wear, report)
    if wear in VALUE_STATES:
        team_pixels(glb, wear, report)
        value_split(glb, wear, report)
    if wear in OPERATING:
        salt_share(glb, wear, report)


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "..", "public", "models", "tessarine", "units")
    report = Report()
    models = {wear: kit.Glb(os.path.join(folder, name)) for wear, name in STATES.items()}
    for wear, glb in models.items():
        check_state(glb, models[100], wear, report)
    beats(models[100], report)
    damage_counts(report)
    rts_pixels(models[100], kit.Glb(os.path.join(folder, "..", "..", RIVAL)), report)
    monotonic(models, report)
    sys.exit(1 if report.failed else 0)


if __name__ == "__main__":
    main()
