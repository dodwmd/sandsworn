"""Glint path check: hood to chute to bin (plain Python with numpy; the bin to tower and tower to silo joints are refinery_seating's).

The head is one assembly (its pieces, box against box, form one connected group), and in every position of its travel the chute's
tip stands inside the bin's opening in plan and is never more than TIP_ABOVE_RIM over the rim, nor down at the bin's floor. The
opening is read from the bin's own surfaces: a point is in the opening where the highest upward surface of the bin under it is
well under the rim (the floor), not a wall top.
"""

import numpy as np

import refinery_planted
import refinery_seating as seating
import refinery_states as layout

TIP_ABOVE_RIM = 0.03
WELL_DEPTH = 0.05
WELD = 1e-4
TOUCH = 1e-3
TIP_SAMPLES = 5
PLANTED_PIECE = ((2.0, 2.1), (1.0, 1.1), (1.0, 1.1))


def weld_keys(triangles):
    return [tuple(np.round(point, 4)) for point in triangles.reshape(-1, 3)]


def head_pieces(triangles):
    """Boxes (low, high) of the pieces of the head that share vertices."""
    keys = weld_keys(triangles)
    parent = {}

    def find(key):
        while parent.setdefault(key, key) != key:
            parent[key] = parent[parent[key]]
            key = parent[key]
        return key

    for i in range(0, len(keys), 3):
        parent[find(keys[i])] = find(keys[i + 1])
        parent[find(keys[i + 1])] = find(keys[i + 2])
    groups = {}
    for key, point in zip(keys, triangles.reshape(-1, 3)):
        groups.setdefault(find(key), []).append(point)
    return [(np.min(group, axis=0), np.max(group, axis=0)) for group in groups.values()]


def touching(first, second):
    return bool(np.all(first[0] <= second[1] + TOUCH) and np.all(second[0] <= first[1] + TOUCH))


def assembly_problems(head):
    """The pieces of the head, joined where their boxes touch or overlap, form one group."""
    pieces = head_pieces(head)
    reached, frontier = {0}, [0]
    while frontier:
        current = frontier.pop()
        for other in range(len(pieces)):
            if other not in reached and touching(pieces[current], pieces[other]):
                reached.add(other)
                frontier.append(other)
    return [] if len(reached) == len(pieces) else [f"the head is {len(pieces)} pieces, only {len(reached)} of them joined"]


def tip_of(head):
    """Plan points along the chute's west end (its tip) and the height of the tip's underside."""
    points = head.reshape(-1, 3)
    tip = points[points[:, 0] <= points[:, 0].min() + WELD]
    ys = np.linspace(tip[:, 1].min(), tip[:, 1].max(), TIP_SAMPLES)
    return [(tip[0, 0], y) for y in ys], tip[:, 2].min()


def tip_problems(bin_triangles, head, label):
    plan, bottom = tip_of(head)
    rim = bin_triangles.reshape(-1, 3)[:, 2].max()
    problems = []
    for x, y in plan:
        heights = seating.covering(bin_triangles, x, y)
        if not len(heights) or heights.max() > rim - WELL_DEPTH:
            return [f"{label}: the chute tip at ({x:.2f}, {y:.2f}) is not inside the bin's opening"]
        if bottom <= heights.max():
            problems.append(f"{label}: the chute tip at z {bottom:.3f} reaches the bin's floor at {heights.max():.3f}")
    if bottom - rim > TIP_ABOVE_RIM:
        problems.append(f"{label}: the chute tip is {bottom - rim:.3f} over the bin's rim, more than {TIP_ABOVE_RIM}")
    return problems


def glint_problems(by_part):
    """Problems of the glint path in one pose of a model (triangles by part): skipped when the head or the bin is gone."""
    if "gantry_head" not in by_part or "intake_bin" not in by_part:
        return []
    head, bin_triangles = by_part["gantry_head"], by_part["intake_bin"]
    problems = assembly_problems(head)
    lowered_head = head - np.array([0.0, 0.0, layout.GANTRY_TRAVEL])
    return problems + tip_problems(bin_triangles, head, "head at its pose") + tip_problems(bin_triangles, lowered_head, "head lowered")


def planted_heads(by_part):
    """The head of the model three ways wrong: 0.10 too high, 0.20 to the side, and with a piece on its own."""
    head = by_part["gantry_head"]
    alone = refinery_planted.box_triangles(*PLANTED_PIECE)
    return {
        "a head 0.10 too high": head + np.array([0.0, 0.0, 0.10]),
        "a head 0.20 to the side": head + np.array([0.0, 0.20, 0.0]),
        "a head with a piece on its own": np.concatenate([head, alone]),
    }


def selftest_problems(by_part):
    return [f"glint check misses {label}" for label, head in planted_heads(by_part).items() if not glint_problems({**by_part, "gantry_head": head})]
