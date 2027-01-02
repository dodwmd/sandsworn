"""Tessarine scout buggy damage states as data (no Blender imports, so checks run in plain Python).

Every part is built at rest and carries its damage as a node rotation and offset; cloth holes are that state's own geometry
(chapter 11 section 2). Each state is the previous one plus new damage: DELTAS lists only what is new, STATE is the running
merge. Angles are degrees about HINGES[part] and only grow; shifts only grow per axis; gone parts stay gone; holes only add.

Keys: gone (part names removed), hinge {part: degrees}, shift {part: (x, y, z)}, holes {cloth: cells cut out}, smoke
(smoke anchors present). Cell indices are the low-poly grid of the cloth; "all" removes the whole cloth.
"""

from slab_works_states import merged

PREFIX = "scout_buggy_"
ORDER = (100, 60, 25, 0)
ALL = "all"

# part: (pivot, hinge axis). The pivot is the real joint and moves with the part in every state.
HINGES = {
    "hoop": ((-0.13, -0.13, 0.30), (1.0, 0.0, 0.0)),
    "visor": ((0.0, -0.13, 0.47), (1.0, 0.0, 0.0)),
    "post": ((0.0, 0.30, 0.30), (1.0, 0.0, 0.0)),
    "gun": ((0.0, 0.30, 0.45), (1.0, 0.0, 0.0)),
}
# chapter 11 T6 soft beats a runtime drives about the node pivots; tess_buggy_check measures the tip travel on the mesh
BEATS = {
    "visor_flap": {"part": "visor", "range": (-6.0, 12.0)},
    "gun_recoil": {"part": "gun", "travel": 0.06},
    "gun_yaw": {"part": "gun", "range": (-60.0, 60.0), "axis": (0.0, 0.0, 1.0)},
}
WHEEL_X, WHEEL_R, WHEEL_Y = 0.305, 0.17, 0.30
WHEEL_AXLES = {"FL": (-1, WHEEL_Y), "FR": (1, WHEEL_Y), "BL": (-1, -WHEEL_Y), "BR": (1, -WHEEL_Y)}
RIBBON_Y = 0.205
RIBBONS = {"FL": (-1, RIBBON_Y), "FR": (1, RIBBON_Y), "BL": (-1, -RIBBON_Y), "BR": (1, -RIBBON_Y)}
PARENT = {
    "hoop": "body", "visor": "hoop", "cap_shade": "hoop", "post": "body", "gun": "post", "rack": "body", "bonnet": "body",
    "door_L": "body", "door_R": "body", "seat": "body", "floor": "body",
    **{f"ribbon_{tag}": "body" for tag in RIBBONS},
}
ANCHOR_HOSTS = {"anchor_muzzle": "gun", "anchor_dust_L": "body", "anchor_dust_R": "body", "smoke_engine": "body"}
ANCHORS = tuple(ANCHOR_HOSTS)
# cloth name: (part, low-poly cells)
CLOTHS = {
    "sail": ("cap_shade", (5, 4)), "bonnet": ("bonnet", (3, 2)), "door_L": ("door_L", (3, 2)), "door_R": ("door_R", (3, 2)),
    "visor": ("visor", (4, 3)), "floor": ("floor", (2, 3)),
}
WRECK_GONE = ("visor", "seat", "floor", "rack", "ribbon_FL", "ribbon_FR", "ribbon_BL", "ribbon_BR", "wheel_FR", "wheel_BL")


def cell_block(name, columns, rows):
    return {(i, j) for i in columns for j in rows if i < CLOTHS[name][1][0] and j < CLOTHS[name][1][1]}


# low-poly cells carrying the TEAM tag; a cloth absent here is not TEAM
TEAM_CELLS = {
    "sail": cell_block("sail", (1, 2, 3), (1, 2, 3)),
    "bonnet": cell_block("bonnet", range(3), range(2)),
    "door_L": cell_block("door_L", range(3), range(2)),
    "door_R": cell_block("door_R", range(3), range(2)),
}
# what stays of a TEAM cloth at the wreck: the cells nearest its attachment, a scorched stub
WRECK_CELLS = {
    "sail": cell_block("sail", (1, 2, 3), range(4)) - {(3, 3)},
    "bonnet": cell_block("bonnet", range(3), range(2)) - {(2, 1)},
    "door_L": cell_block("door_L", range(3), range(2)) - {(2, 1)},
    "door_R": cell_block("door_R", range(3), range(2)) - {(2, 1)},
}


def team_cell(name):
    cells = TEAM_CELLS.get(name)
    return None if cells is None else (lambda i, j: (i, j) in cells)


def cells_except(name, kept):
    columns, rows = CLOTHS[name][1]
    return tuple((i, j) for j in range(rows) for i in range(columns) if (i, j) not in kept)


def wreck_holes():
    return {name: cells_except(name, WRECK_CELLS[name]) for name in WRECK_CELLS}


DELTAS = {
    100: {},
    60: {
        "gone": ("ribbon_FR", "ribbon_BL"),
        "holes": {"visor": ((1, 1), (3, 2))},
    },
    25: {
        "gone": ("visor", "ribbon_FL", "ribbon_BR", "rack"),
        "hinge": {"post": -4.0},
        "shift": {"wheel_FR": (0.0, 0.04, 0.0)},
        "holes": {"floor": ((0, 0),)},
        "smoke": True,
    },
    0: {
        "gone": WRECK_GONE,
        "hinge": {"hoop": 6.0, "post": -8.0, "gun": -4.0},
        "shift": {"gun": (0.0, 0.0, -0.04)},
        "holes": wreck_holes(),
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
    """Part hierarchy of one state: the tree is the same in every state, only leaf parts go."""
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
