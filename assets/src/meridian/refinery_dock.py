"""Dock checks: the shipped harvester (refinery_lane) against every refinery part (plain Python with numpy).

Three tests, all derived from the lane: `dock_problems` parks the harvester on the anchor and tests exact edge and triangle
crossings (and vertices inside the other's solid) against every harvester part, with the gantry head at its pose, lowered the full travel, and lowered with HEADROOM to
spare; `wheel_support_problems` tests that every wheel contact lies within SUPPORT_TOLERANCE of a supporting surface (an upward
surface of the refinery below it, or the ground of the ring tile); `approach_problems` backs the harvester in from the ring tile to
the anchor in STEP tile steps at the lane floor and reports every crossing on the way. Points are source axes (x, y, z up).
"""

import numpy as np

import refinery_lane
import refinery_planted
import refinery_seating as seating
import refinery_states as layout

LANE = refinery_lane.LANE
HEADROOM = 0.02
MARGIN = 1e-5
CHUNK = 20000
SUPPORT_TOLERANCE = 0.01
STEP = 0.01
RAISED = 0.10
PLANTED_PAD = ((1.40, 1.48), (-0.075, 0.075), (0.0, 0.24))


def pierces(p, q, triangles):
    """Per row: the segment p-q crosses the triangle strictly inside both (p, q: (n, 3); triangles: (n, 3, 3))."""
    a, b, c = triangles[:, 0], triangles[:, 1], triangles[:, 2]
    normal = np.cross(b - a, c - a)
    length = np.linalg.norm(normal, axis=1)
    ok = length > 1e-9
    unit = normal / np.where(ok, length, 1.0)[:, None]
    dp, dq = ((p - a) * unit).sum(axis=1), ((q - a) * unit).sum(axis=1)
    straddles = ok & (dp * dq < 0) & (np.minimum(np.abs(dp), np.abs(dq)) > MARGIN)
    point = p + (q - p) * (dp / np.where(straddles, dp - dq, 1.0))[:, None]
    area = np.where(ok, (normal * normal).sum(axis=1), 1.0)
    wa = (np.cross(c - b, point - b) * normal).sum(axis=1) / area
    wb = (np.cross(a - c, point - c) * normal).sum(axis=1) / area
    return straddles & (wa > MARGIN) & (wb > MARGIN) & (1 - wa - wb > MARGIN)


def candidate_pairs(first, second):
    low_a, high_a = first.min(axis=1), first.max(axis=1)
    low_b, high_b = second.min(axis=1), second.max(axis=1)
    overlap = np.all((low_a[:, None] < high_b[None]) & (low_b[None] < high_a[:, None]), axis=2)
    return np.argwhere(overlap)


def edges_pierce(first, second, pairs):
    """True when an edge of a triangle of `first` pierces its paired triangle of `second` (pairs: rows of (first, second))."""
    for start in range(0, len(pairs), CHUNK):
        i, j = pairs[start:start + CHUNK].T
        if any(pierces(first[i, k], first[i, (k + 1) % 3], second[j]).any() for k in range(3)):
            return True
    return False


def soups_cross(first, second):
    """True when an edge of a triangle of one soup pierces a triangle of the other."""
    pairs = candidate_pairs(first, second)
    return bool(len(pairs)) and (edges_pierce(first, second, pairs) or edges_pierce(second, first, pairs[:, ::-1]))


def vertices_inside(points, triangles):
    """True when a point of `points` lies inside the solid of `triangles` (an upward ray crosses it an odd number of times, so a solid
    whose bottom is open still counts); the surface tests alone miss a part that enters another through its open bottom."""
    low, high = triangles.reshape(-1, 3).min(axis=0), triangles.reshape(-1, 3).max(axis=0)
    near = points[np.all((points > low + MARGIN) & (points < high - MARGIN), axis=1)]
    return any(seating.inside_solid(triangles, point) for point in near)


def soups_overlap(first, second):
    """True when the two soups cross, or a vertex of one lies inside the solid of the other."""
    return soups_cross(first, second) or vertices_inside(first.reshape(-1, 3), second) or vertices_inside(second.reshape(-1, 3), first)


def boxes_meet(first, second):
    a, b = first.reshape(-1, 3), second.reshape(-1, 3)
    return bool(np.all(a.min(axis=0) < b.max(axis=0)) and np.all(b.min(axis=0) < a.max(axis=0)))


def lowered(by_part):
    """The soup with the head at the end of its travel (a node move along Z)."""
    out = dict(by_part)
    if "gantry_head" in out:
        out["gantry_head"] = out["gantry_head"] - np.array([0.0, 0.0, layout.GANTRY_TRAVEL])
    return out


def crossing_pairs(refinery, harvester_parts):
    return [(name, other) for name, own in refinery.items() for other, theirs in harvester_parts.items() if boxes_meet(own, theirs) and soups_overlap(own, theirs)]


def crossings(refinery, harvester_parts, label):
    return [f"{label}: {name} crosses harvester {other}" for name, other in crossing_pairs(refinery, harvester_parts)]


def dock_problems(model, lift=0.0):
    """Crossings of the harvester at the dock (standing `lift` above the lane floor): head at its pose, lowered, and lowered with headroom."""
    at_rest = model.triangles_by_part()
    problems = crossings(at_rest, LANE.parked(lift=lift), "head at rest")
    down = lowered(at_rest)
    problems += crossings(down, LANE.parked(lift=lift), "head lowered")
    if "gantry_head" in down:
        problems += crossings({"gantry_head": down["gantry_head"]}, LANE.parked(lift=lift + HEADROOM), f"head lowered, harvester {HEADROOM} higher")
    return problems


def support_gap(triangles, x, y, z):
    """How far the point (x, y, z) is above the highest upward surface at or below it (the ring tile's ground is a surface at the lane floor)."""
    surfaces = np.append(seating.covering(triangles, x, y), refinery_lane.GRADE)
    return z - surfaces[surfaces <= z + SUPPORT_TOLERANCE].max()


def wheel_support_problems(model, x=refinery_lane.DOCK_X, lift=0.0):
    """Every wheel contact of the harvester standing at x lies within SUPPORT_TOLERANCE of a supporting surface."""
    triangles = np.concatenate(list(model.triangles_by_part().values()))
    problems = []
    for wheel, contacts in LANE.wheel_contacts(x, lift).items():
        gaps = [support_gap(triangles, *point) for point in contacts]
        if max(gaps) > SUPPORT_TOLERANCE:
            problems.append(f"{wheel} stands {max(gaps):.3f} over its support at x {x:.2f}")
    return problems


def approach_positions():
    steps = round((refinery_lane.RING_TILE_X - refinery_lane.DOCK_X) / STEP)
    return [refinery_lane.RING_TILE_X - k * STEP for k in range(steps + 1)]


def approach_problems(model, lift=0.0):
    """The harvester backs in from the ring tile to the anchor, standing `lift` above the lane floor: the first crossing of each pair on the way."""
    at_rest = model.triangles_by_part()
    seen, problems = set(), []
    for x in approach_positions():
        for pair in crossing_pairs(at_rest, LANE.parked(x, lift)):
            if pair not in seen:
                seen.add(pair)
                problems.append(f"approach at x {x:.2f}: {pair[0]} crosses harvester {pair[1]}")
    return problems


def selftest_problems(model):
    """Each test must catch its planted fault: a harvester standing too high, and a box in the lane on the way in."""
    problems = []
    if not dock_problems(model, RAISED):
        problems.append(f"dock crossings miss a harvester standing {RAISED} too high")
    if not wheel_support_problems(model, lift=RAISED):
        problems.append(f"wheel support misses a harvester standing {RAISED} too high")
    if not approach_problems(refinery_planted.PlantedBox(model, *PLANTED_PAD)):
        problems.append("approach sweep misses a box in the lane")
    return problems


def model_problems(model):
    return dock_problems(model) + wheel_support_problems(model) + approach_problems(model)
