"""Tessarine harvester damage states as data (no Blender imports, so checks run in plain Python).

Every part is built at rest and carries its damage as a node rotation and offset; cloth holes are that state's own geometry
(chapter 11 section 2). Each state is the previous one plus new damage: DELTAS lists only what is new, STATE is the running
merge. Angles are degrees about HINGES[part] and only grow; shifts only grow per axis; gone parts stay gone; holes only add.

Keys: gone (part names removed), hinge {part: degrees}, shift {part: (x, y, z)}, holes {cloth: cells cut out}, smoke
(smoke anchors present). Cell indices are the low-poly grid of the cloth; "all" removes the whole cloth.
"""

from slab_works_states import merged

ORDER = (100, 60, 25, 0)
ALL = "all"

# part: (pivot, hinge axis). The pivot is the real joint and moves with the part in every state.
HINGES = {
    "hopper": ((0.30, -0.56, 0.44), (1.0, 0.0, 0.0)),
    "lid": ((0.0, -0.56, 0.80), (1.0, 0.0, 0.0)),
    "cab_shade": ((0.0, 0.47, 0.81), (1.0, 0.0, 0.0)),
    "header": ((0.0, 0.50, 0.55), (1.0, 0.0, 0.0)),
}
SLING_PIVOT = (0.0, -0.41, 0.56)
# chapter 11 T6 soft beats a runtime drives about the node pivots; tess_harvester_check measures the tip travel on the mesh
BEATS = {
    "header_shudder": {"part": "header", "range": (-10.0, 10.0)},
    "sling_rise": {"part": "sling", "per_step": 0.06, "steps": 2},
    "shade_swing": {"part": "cab_shade", "range": (-10.0, 0.0)},
}
WHEEL_X, WHEEL_R = 0.47, 0.16
WHEEL_AXLES = {"FL": (-1, 0.44), "FR": (1, 0.44), "ML": (-1, -0.06), "MR": (1, -0.06), "BL": (-1, -0.56), "BR": (1, -0.56)}
PARENT = {
    "sling": "hopper", "flap_L": "sling", "flap_R": "sling", "lid": "hopper",
    "ribbon_L1": "hopper", "ribbon_L2": "hopper", "ribbon_R1": "hopper", "ribbon_R2": "hopper",
    "load_50": "sling", "load_100": "sling", "tines": "header",
}
FALLBACK_PARENT = {"flap_L": "hopper", "flap_R": "hopper"}
ANCHOR_HOSTS = {
    "anchor_dust_L": "frame", "anchor_dust_R": "frame", "anchor_exhaust": "engine", "anchor_intake": "header",
    "smoke_engine": "engine", "smoke_hopper": "hopper",
}
# cloth name: (part, low-poly cells)
CLOTHS = {"sling": ("sling", (5, 2)), "funnel": ("header", (5, 2)), "floor": ("cab", (2, 2)), "flap_L": ("flap_L", (3, 2)),
          "flap_R": ("flap_R", (3, 2)), "lid": ("lid", (3, 3)), "shade": ("cab_shade", (4, 3))}
TINE_X = (-0.40, -0.14, 0.14, 0.40)
TINE_ROOT_CELLS = dict(zip(TINE_X, ((0, 0), (1, 0), (3, 0), (4, 0))))
WRECK_GONE = ("sling", "cab", "load_50", "load_100", "ribbon_L1", "ribbon_R1")


def cell_block(name, columns, rows):
    return {(i, j) for i in columns for j in rows if i < CLOTHS[name][1][0] and j < CLOTHS[name][1][1]}


# low-poly cells carrying the TEAM tag; a cloth absent here is not TEAM
TEAM_CELLS = {
    "lid": cell_block("lid", (1,), (0, 1)),
    "shade": cell_block("shade", (1, 2), (0, 1)),
    "flap_L": cell_block("flap_L", range(3), range(2)),
    "flap_R": cell_block("flap_R", range(3), range(2)),
}
# the cells a cloth is tied to its tube by, where that is fewer than its TEAM cells (or it has none)
ATTACH_CELLS = {
    "funnel": {(0, 0), (4, 0)},
    "flap_L": cell_block("flap_L", range(3), (0,)),
    "flap_R": cell_block("flap_R", range(3), (0,)),
}


def wreck_cells(name):
    """What stays of a cloth at the wreck: the cells it is attached by, else its TEAM cells (a scorched block at its own seam)."""
    return ATTACH_CELLS.get(name, TEAM_CELLS.get(name, set()))


def team_cell(name):
    cells = TEAM_CELLS.get(name)
    return None if cells is None else (lambda i, j: (i, j) in cells)


def wreck_tines():
    """The tines whose root cell of the funnel survives the wreck."""
    return tuple(x for x in TINE_X if TINE_ROOT_CELLS[x] in wreck_cells("funnel"))


def cells_except(name, kept):
    columns, rows = CLOTHS[name][1]
    return tuple((i, j) for j in range(rows) for i in range(columns) if (i, j) not in kept)


def wreck_holes():
    return {name: cells_except(name, wreck_cells(name)) for name, (part, _) in CLOTHS.items() if part not in WRECK_GONE}


DELTAS = {
    100: {},
    60: {
        "gone": ("ribbon_R2",),
        "holes": {"sling": ((1, 0), (3, 0))},
    },
    25: {
        "gone": ("ribbon_L2",),
        "hinge": {"hopper": 6, "lid": -5, "cab_shade": 5, "header": -10},
        "shift": {"wheel_BR": (0.0, 0.04, 0.0)},
        "holes": {"sling": ((2, 0),), "funnel": ((1, 1), (3, 1)), "floor": ((0, 0),)},
        "smoke": True,
    },
    0: {
        "gone": WRECK_GONE,
        "hinge": {"hopper": 9, "lid": -9, "cab_shade": 10, "header": -14},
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
    """Part hierarchy of one state: a flap whose sling is gone hangs from the hopper."""
    return {name: FALLBACK_PARENT.get(name, parent) if is_gone(wear, parent) else parent for name, parent in PARENT.items()}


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
