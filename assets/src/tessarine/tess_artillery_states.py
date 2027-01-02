"""Tessarine artillery damage states and part tree as data (no Blender imports, so checks run in plain Python).

Every part is built at rest and carries its damage as a node rotation and offset; cloth holes and wreck stubs are that state's
own geometry (chapter 11 section 2). Each state is the previous one plus new damage: DELTAS lists only what is new, STATE is the
running merge. Angles are degrees about HINGES[part] and only grow, shifts only grow per axis, gone parts stay gone, holes only add.

Chapter 11 section C wear row: wear 60 loses one apron slat row; wear 25 loses one more (rows 3 and 4 of 5 are gone, 40% of the
slats), offsets one outrigger foot 0.05 and loses the ammo bin lid; the wreck loses the apron, the shield lining and the deck tarp,
droops the cradle 6 degrees, tips the barrel down 5 degrees about its sleeve (the row says "dropped 0.04") and reduces the roof and
the cradle cheek plates to scorched stubs. The cradle rides on its trunnion and the barrel slides in the cradle, so elevation
(cradle about TRUNNION) and recoil (barrel along its own axis, 0.2 as the row says) are code-driven beats on top of the damage pose.
"""

from slab_works_states import merged

ORDER = (100, 60, 25, 0)
ALL = "all"
PREFIX = "artillery_"
POD_R = 0.13
TUBE_R = 0.075
RAIL_X, RAIL_Z = 0.30, 0.33
HULL_Y = (-0.60, 0.40)
TRUNNION = (0.0, 0.04, 0.58)
CRADLE_X, CRADLE_Y = 0.14, (-0.16, 0.40)
CRADLE_BAR_Z = 0.435
TARP_Y, TARP_HALF = (0.14, 0.40), 0.22
BARREL_Z = TRUNNION[2]
APRON_PIVOT = (0.0, -0.34, 0.58)
APRON_HALF = 0.20
APRON_CELLS = (2, 5)
SLEEVE_Y = (0.34, 0.40)
SLEEVE_PIVOT = (0.0, 0.37, BARREL_Z)


def skeleton_members():
    """{name: (node, start, end, radius)} of the eight primary members T1 counts: the straight tubes of the skeleton, which are the
    hull rails and cross tubes, the cradle rails and cross-bar and the apron's top rail. Sheets (shield lining, roof, apron cloth, cheek plates, tarp),
    solids (bogie pods, trunnion pedestals, shield plate, feet, bin, sleeve ring) and the gun barrel (chapter 11 T1 allows 0.06) are not members."""
    members = {}
    for label, side in (("L", -1), ("R", 1)):
        members[f"rail_{label}"] = ("hull", (side * RAIL_X, HULL_Y[0], RAIL_Z), (side * RAIL_X, HULL_Y[1], RAIL_Z), TUBE_R)
        members[f"cradle_rail_{label}"] = ("cradle", (side * CRADLE_X, CRADLE_Y[0], BARREL_Z), (side * CRADLE_X, CRADLE_Y[1], BARREL_Z), TUBE_R)
    for y, end in ((HULL_Y[0], "rear"), (HULL_Y[1], "front")):
        members[f"cross_{end}"] = ("hull", (-RAIL_X, y, RAIL_Z), (RAIL_X, y, RAIL_Z), TUBE_R)
    members["cradle_bar"] = ("cradle", (-CRADLE_X, CRADLE_Y[0], CRADLE_BAR_Z), (CRADLE_X, CRADLE_Y[0], CRADLE_BAR_Z), TUBE_R)
    members["apron_rail"] = ("apron", (-APRON_HALF, APRON_PIVOT[1], APRON_PIVOT[2]), (APRON_HALF, APRON_PIVOT[1], APRON_PIVOT[2]), TUBE_R)
    return members


MEMBERS = skeleton_members()
CLOTH_NODES = ("apron", "cheek_L", "cheek_R", "tarp", "roof", "shield")

# part: (pivot, hinge axis); the pivot is the real joint and moves with its part in every state
HINGES = {
    "cradle": (TRUNNION, (1.0, 0.0, 0.0)),
    "barrel": (SLEEVE_PIVOT, (1.0, 0.0, 0.0)),
    "apron": (APRON_PIVOT, (1.0, 0.0, 0.0)),
}
BEATS = {
    "elevation": {"part": "cradle", "range": (0.0, 25.0), "step": 1.0},
    "recoil": {"part": "barrel", "distance": 0.2, "steps": 3},
    "apron_swing": {"part": "apron", "range": (-10.0, 10.0)},
}
TRACK_TAGS = ("FL", "FR", "BL", "BR")
PARENT = {
    "cradle": "hull", "barrel": "cradle", "cheek_L": "cradle", "cheek_R": "cradle", "shield": "hull", "plate": "hull", "roof": "hull", "apron": "hull",
    "pedestal_L": "hull", "pedestal_R": "hull", "bin": "hull", "bin_lid": "bin", "tarp": "hull", "foot_L": "hull", "foot_R": "hull",
    **{f"track_{tag}": "hull" for tag in TRACK_TAGS},
}
ANCHOR_HOSTS = {
    "anchor_muzzle": "barrel", "anchor_exhaust": "hull", "anchor_spade_dust": "foot_R", "smoke_cradle": "cradle", "smoke_hull": "hull",
}
ANCHORS = tuple(ANCHOR_HOSTS)
# cloth name: (part, low-poly cells)
CLOTHS = {"apron": ("apron", APRON_CELLS)}
DELTAS = {
    100: {},
    60: {"holes": {"apron": ((0, 4), (1, 4))}},
    25: {
        "gone": ("bin_lid",),
        "holes": {"apron": ((0, 3), (1, 3))},
        "shift": {"foot_R": (0.0, -0.05, 0.0)},
        "smoke": True,
    },
    0: {
        "gone": ("apron", "shield", "tarp"),
        "hinge": {"cradle": -6.0, "barrel": -5.0},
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
