"""Docking check: the shipped harvester GLB, parked at the dock anchor, against every refinery part (plain Python with numpy).

The harvester backs in (yaw -90 degrees: cab east, hopper west) with its centre on `anchor_dock`, standing on the deck. Its parts
are taken as shipped and never move. The gantry head is taken in the state's pose and lowered the full travel; in both poses no
triangle of any refinery part may cross a triangle of any harvester part (exact edge and triangle tests). The lowered head is also
tried against the harvester raised by HEADROOM, so the hood never rests on the load. Points are source axes (x, y, z up).
"""

import math

import numpy as np

import refinery_states as layout

HEADROOM = 0.02
MARGIN = 1e-5
CHUNK = 20000


def harvester_matrix(lift=0.0):
    """The shipped harvester (forward +Y, wheels on z 0) turned by the dock yaw, centre on the dock anchor, standing on the deck."""
    yaw = math.radians(layout.DOCK_YAW_DEGREES)
    matrix = np.eye(4)
    matrix[:2, :2] = [[math.cos(yaw), -math.sin(yaw)], [math.sin(yaw), math.cos(yaw)]]
    matrix[:3, 3] = (*layout.DOCK_AT, layout.DECK + lift)
    return matrix


def parked(harvester, lift=0.0):
    """The harvester's triangles by part in the refinery's frame."""
    matrix = harvester_matrix(lift)
    return {name: (np.c_[t.reshape(-1, 3), np.ones(3 * len(t))] @ matrix.T)[:, :3].reshape(-1, 3, 3) for name, t in harvester.triangles_by_part().items()}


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


def lowered(by_part):
    """The soup with the head at the end of its travel (a node move along Z)."""
    out = dict(by_part)
    if "gantry_head" in out:
        out["gantry_head"] = out["gantry_head"] - np.array([0.0, 0.0, layout.GANTRY_TRAVEL])
    return out


def crossings(refinery, harvester_parts, label):
    return [f"{label}: {name} crosses harvester {other}" for name, own in refinery.items() for other, theirs in harvester_parts.items() if soups_cross(own, theirs)]


def dock_problems(model, harvester, lift=0.0):
    """Problems with the harvester at the dock (standing `lift` high) in one refinery state: the head at its pose, lowered, and lowered with headroom."""
    at_rest = model.triangles_by_part()
    problems = crossings(at_rest, parked(harvester, lift), "head at rest")
    down = lowered(at_rest)
    problems += crossings(down, parked(harvester, lift), "head lowered")
    if "gantry_head" in down:
        problems += crossings({"gantry_head": down["gantry_head"]}, parked(harvester, lift + HEADROOM), f"head lowered, harvester {HEADROOM} higher")
    return problems
