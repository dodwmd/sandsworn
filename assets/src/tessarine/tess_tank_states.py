"""Tessarine medium tank damage states and part tree as data (no Blender imports, so checks run in plain Python).

Every part is built at rest and carries its damage as a node rotation and offset; cloth holes and wreck stubs are that state's
own geometry (chapter 11 section 2). Each state is the previous one plus new damage: DELTAS lists only what is new, STATE is the
running merge. Angles are degrees about HINGES[part] and only grow, shifts only grow per axis, gone parts stay gone, holes only add.

Chapter 11 section C wear row: wear 60 loses one scale row and tears the turret rear cloth; wear 25 loses half the skirt, the
rear cloth and one hull bedroll and offsets the turret 0.04; the wreck loses every untagged cloth, drops the turret a further 0.04,
bends the barrel and reduces the TEAM parts to scorched stubs.
"""

import math

from slab_works_states import merged

ORDER = (100, 60, 25, 0)
ALL = "all"
PREFIX = "medium_tank_"
POD_R = 0.135
TUBE_R = 0.075
RAIL_X, RAIL_Y, RAIL_Z = 0.30, 0.56, 0.31
DRUM_CENTRE, DRUM_R, DRUM_Z = (0.0, 0.05), 0.22, (0.37, 0.43)
POST_R, POST_Y, POST_BASE, POST_TOP = 0.075, (-0.05, 0.18), 0.43, 0.60
FLANGE_Z, FLANGE_SEGS, FLANGE_MARGIN = (0.43, 0.45), 8, 0.01
FLANGE_R = (DRUM_R + POST_R + FLANGE_MARGIN) / math.cos(math.pi / FLANGE_SEGS)
BARREL_Z = 0.53


def post_x(y):
    """Canopy posts stand on the drum rim: their centre is DRUM_R from the drum axis, and the flange reaches past their feet."""
    return math.sqrt(DRUM_R**2 - (y - DRUM_CENTRE[1]) ** 2)


def skeleton_members():
    """{name: (node, start, end, radius)} of the primary members T1 counts: the straight tubes of the skeleton, which are the hull rails and
    cross tubes and the turret's canopy posts. Sheets (cloth, plates, skirts), solids (turret drum, race collar, bogie pods), the gun barrel
    (chapter 11 T1 allows 0.06) and stowed cargo (bedrolls, bags) are not members."""
    members = {}
    for label, side in (("L", -1), ("R", 1)):
        members[f"rail_{label}"] = ("hull", (side * RAIL_X, -RAIL_Y, RAIL_Z), (side * RAIL_X, RAIL_Y, RAIL_Z), TUBE_R)
        for y, end in zip(POST_Y, ("rear", "front")):
            members[f"post_{end}_{label}"] = ("turret", (side * post_x(y), y, POST_BASE), (side * post_x(y), y, POST_TOP), POST_R)
    for y, end in ((-RAIL_Y, "rear"), (RAIL_Y, "front")):
        members[f"cross_{end}"] = ("hull", (-RAIL_X, y, RAIL_Z), (RAIL_X, y, RAIL_Z), TUBE_R)
    return members


MEMBERS = skeleton_members()
CLOTH_NODES = ("roof", "rear_cloth", "flap_L", "flap_R", "hatch_cmd", "hatch_ldr", "plate_front", "scale_row", "skirt_L1", "skirt_L2", "skirt_R1", "skirt_R2")


# part: (pivot, hinge axis); the pivot is the real joint and moves with its part in every state
HINGES = {
    "rear_cloth": ((0.0, -0.15, 0.64), (1.0, 0.0, 0.0)),
    "barrel": ((0.0, 0.27, BARREL_Z), (1.0, 0.0, 0.0)),
}
BEATS = {
    "rear_cloth_swing": {"part": "rear_cloth", "range": (-10.0, 0.0)},
    "recoil": {"part": "barrel", "distance": 0.12, "steps": 3},
    "turret_yaw": {"part": "turret", "step": 5.0},
}
TRACK_TAGS = ("FL", "FR", "BL", "BR")
PARENT = {
    "turret": "hull", "plate_front": "hull", "scale_row": "plate_front", "hatch_cmd": "hull", "hatch_ldr": "hull",
    "bedroll_L": "hull", "bedroll_R": "hull", "skirt_L1": "hull", "skirt_L2": "hull", "skirt_R1": "hull", "skirt_R2": "hull",
    "roof": "turret", "flap_L": "turret", "flap_R": "turret", "rear_cloth": "turret",
    "barrel": "turret", "stowage_L": "turret", "stowage_R": "turret",
    **{f"track_{tag}": "hull" for tag in TRACK_TAGS},
}
ANCHOR_HOSTS = {
    "anchor_muzzle": "barrel", "anchor_dust_L": "track_BL", "anchor_dust_R": "track_BR", "anchor_exhaust_L": "hull",
    "anchor_exhaust_R": "hull", "smoke_engine": "hull", "smoke_track": "track_BL", "smoke_turret": "turret",
}
ANCHORS = tuple(ANCHOR_HOSTS)
# cloth name: (part, low-poly cells)
CLOTHS = {"rear_cloth": ("rear_cloth", (4, 2))}
WRECK_GONE = ("skirt_L1", "skirt_R1", "flap_L", "flap_R", "bedroll_L")
DELTAS = {
    100: {},
    60: {"gone": ("scale_row",), "holes": {"rear_cloth": ((1, 1), (3, 0))}},
    25: {
        "gone": ("skirt_L2", "skirt_R2", "rear_cloth", "bedroll_R"),
        "shift": {"turret": (0.0, -0.04, 0.0)},
        "smoke": True,
    },
    0: {
        "gone": WRECK_GONE,
        "hinge": {"barrel": -5.0},
        "shift": {"turret": (0.0, -0.04, -0.04)},
    },
}


def union(old, new):
    if old == ALL or new == ALL:
        return ALL
    return tuple(dict.fromkeys(tuple(old) + tuple(new)))


def merge_holes(base, extra):
    out = dict(base)
    for name, cells in extra.items():
        out[name] = union(out.get(name, ()), cells)
    return out


def running_states():
    states, current = {}, {}
    for wear in ORDER:
        delta = dict(DELTAS[wear])
        holes = merge_holes(current.get("holes", {}), delta.pop("holes", {}))
        current = merged(current, delta)
        current["holes"] = holes
        states[wear] = current
    return states


STATE = running_states()


def is_gone(wear, name):
    return name in STATE[wear].get("gone", ())


def parents(wear):
    """Part hierarchy of one state. Every parent stays in every state, so the tree never changes."""
    return dict(PARENT)


def hole_cells(wear, cloth):
    return STATE[wear].get("holes", {}).get(cloth, ())


def cell_kept(wear, cloth):
    """keep(i, j) for one cloth in one state."""
    holes = hole_cells(wear, cloth)
    if holes == ALL:
        return lambda i, j: False
    cut = set(holes)
    return lambda i, j: (i, j) not in cut


def regressions():
    """Messages for every value that shrinks, flips or reverts from one state to the next."""
    problems = []
    for earlier, later in zip(ORDER, ORDER[1:]):
        before, after = STATE[earlier], STATE[later]
        problems += [f"{earlier}->{later}: {n} comes back" for n in before.get("gone", ()) if n not in after.get("gone", ())]
        for key in ("hinge", "shift"):
            for name, old in before.get(key, {}).items():
                new = after.get(key, {}).get(name, old)
                olds, news = (old, new) if isinstance(old, tuple) else ((old,), (new,))
                if not all(abs(b) >= abs(a) and a * b >= 0 for a, b in zip(olds, news)):
                    problems.append(f"{earlier}->{later}: {key} {name} {old} -> {new} shrinks or flips")
        for name, cells in before.get("holes", {}).items():
            later_cells = after.get("holes", {}).get(name, ())
            if cells != ALL and later_cells != ALL and not set(cells) <= set(later_cells):
                problems.append(f"{earlier}->{later}: hole of {name} closes")
    return problems


def dead_entries():
    """Hinge, shift or hole entries written for a part that is already gone in that state."""
    problems, gone = [], ()
    for wear in ORDER:
        gone = gone + tuple(DELTAS[wear].get("gone", ()))
        for key in ("hinge", "shift"):
            problems += [f"{wear}: {key} entry for gone part {name}" for name in DELTAS[wear].get(key, {}) if name in gone]
        problems += [f"{wear}: holes entry for gone cloth {name}" for name in DELTAS[wear].get("holes", {}) if CLOTHS[name][0] in gone]
    return problems
