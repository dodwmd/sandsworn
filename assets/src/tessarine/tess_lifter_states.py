"""Tessarine lifter damage states as data (no Blender imports, so checks run in plain Python).

Every part is built at rest and carries its damage as a node offset; cloth holes, blade stubs and TEAM stubs are that state's own
geometry (chapter 11 section 2). Each state is the previous one plus new damage: DELTAS lists only what is new, STATE is the running
merge. Offsets only grow per axis, gone parts stay gone, holes and stubs only add. Legs and guards never turn: a splayed leg or a
dropped guard is an offset, so every pad stays on z 0.

Keys: gone (part names removed), shift {part: (x, y, z)}, holes {cloth: cells cut out}, blades {rotor: blade indices cut to a
stub}, stubs (TEAM parts reduced to scorched stubs), smoke (smoke anchors present).
"""

from slab_works_states import merged

ORDER = (100, 60, 25, 0)
CORNERS = ("FL", "FR", "BL", "BR")
ALL = "all"
SPAR_Z, TUBE_R = 0.30, 0.075
# corner: (side, ring centre x, y, ring centre-line radius, rotor radius)
RINGS = {"FL": (-1, 0.54, 0.30, 0.26, 0.165), "FR": (1, 0.54, 0.30, 0.26, 0.165), "BL": (-1, 0.45, -0.38, 0.21, 0.125), "BR": (1, 0.45, -0.38, 0.21, 0.125)}
RING_Z = 0.33
BLADES = 3
# hinge pivots of the beats a runtime drives; the pivot is the real joint and rides with its part
CRADLE_PIVOT = (0.0, 0.0, SPAR_Z)
BEATS = {
    "net_sway": {"part": "cradle", "axis": (0.0, 1.0, 0.0), "range": (-25.0, 25.0)},
    "rotor_spin": {"degrees_per_second": 1800.0},
}
PARENT = {"net": "cradle", "shade": "cab", **{f"lip_{c}": f"guard_{c}" for c in CORNERS}}
ANCHOR_HOSTS = {
    "anchor_dust_L": "leg_BL", "anchor_dust_R": "leg_BR", "anchor_hook": "cradle", "smoke_engine": "cab", "smoke_rotor": "guard_BL",
}
# cloth name: (part, low-poly cells)
CLOTHS = {"net": ("net", (3, 2)), "shade": ("shade", (3, 2)), "stern": ("stern", (3, 3))}
WRECK_GONE = ("net", "shade")
STERN_STUB_CELLS = {(1, 0), (1, 1)}

# wear: [(centre, radius)] of the scorch fans over untagged cloth and spar (chapter 11 section 5: 2 to 3 at wear 60)
SCORCH_FANS = {
    100: [],
    60: [((0.40, -0.50, 0.38), 0.12), ((-0.34, 0.30, 0.30), 0.15), ((0.0, 0.62, 0.42), 0.12)],
    25: [((-0.54, 0.30, 0.40), 0.42), ((0.0, 0.0, 0.40), 0.30), ((0.45, -0.38, 0.40), 0.30), ((0.54, 0.30, 0.40), 0.22)],
    0: [((x, y, 0.40), 1.2) for x, y in ((-0.54, 0.30), (0.54, 0.30), (-0.45, -0.38), (0.45, -0.38), (0.0, 0.2), (0.0, -0.5))],
}

DELTAS = {
    100: {},
    60: {
        "holes": {"net": ((1, 0), (2, 1)), "shade": ((2, 1),)},
        "shift": {"leg_BL": (-0.03, 0.0, 0.0)},
    },
    25: {
        "gone": ("net",),
        "holes": {"shade": ((2, 1), (0, 0), (1, 1))},
        "blades": {"BR": (1,)},
        "shift": {"leg_BL": (-0.05, 0.0, 0.0), "leg_FR": (0.04, 0.0, 0.0), "guard_FR": (0.0, 0.0, -0.04)},
        "smoke": True,
    },
    0: {
        "gone": WRECK_GONE,
        "blades": {"FL": (0, 1, 2), "FR": (0, 1, 2), "BL": (0, 1, 2), "BR": (0, 1, 2)},
        "shift": {"leg_BL": (-0.07, 0.0, 0.0), "leg_FR": (0.06, 0.0, 0.0), "guard_FR": (0.0, 0.0, -0.06), "guard_BL": (0.0, 0.0, -0.04)},
        "stubs": True,
    },
}


def running_states():
    states, current = {}, {}
    for wear in ORDER:
        current = merged(current, DELTAS[wear])
        states[wear] = current
    return states


STATE = running_states()


def is_gone(wear, name):
    return name in STATE[wear].get("gone", ())


def parents(wear):
    return {name: parent for name, parent in PARENT.items() if not is_gone(wear, parent)}


def hole_cells(wear, cloth):
    return STATE[wear].get("holes", {}).get(cloth, ())


def cell_kept(wear, cloth):
    """keep(i, j) for one cloth in one state; at the wreck the stern keeps only its stub cells."""
    if wear == 0 and cloth == "stern":
        return lambda i, j: (i, j) in STERN_STUB_CELLS
    cut = set(hole_cells(wear, cloth))
    return lambda i, j: (i, j) not in cut


def blade_stubs(wear, corner):
    return tuple(STATE[wear].get("blades", {}).get(corner, ()))


def shift_of(wear, name):
    return STATE[wear].get("shift", {}).get(name, (0.0, 0.0, 0.0))


def stubbed(wear):
    return bool(STATE[wear].get("stubs"))


def regressions():
    """Messages for every value that shrinks, flips or reverts from one state to the next."""
    problems = []
    for earlier, later in zip(ORDER, ORDER[1:]):
        before, after = STATE[earlier], STATE[later]
        problems += [f"{earlier}->{later}: {n} comes back" for n in before.get("gone", ()) if n not in after.get("gone", ())]
        for name, old in before.get("shift", {}).items():
            new = after.get("shift", {}).get(name, old)
            if not all(abs(b) >= abs(a) and a * b >= 0 for a, b in zip(old, new)):
                problems.append(f"{earlier}->{later}: shift {name} {old} -> {new} shrinks or flips")
        for name, cells in before.get("holes", {}).items():
            if not set(cells) <= set(after.get("holes", {}).get(name, ())):
                problems.append(f"{earlier}->{later}: hole of {name} closes")
        for corner, blades in before.get("blades", {}).items():
            if not set(blades) <= set(after.get("blades", {}).get(corner, ())):
                problems.append(f"{earlier}->{later}: blade stub of {corner} regrows")
        if before.get("stubs") and not after.get("stubs"):
            problems.append(f"{earlier}->{later}: TEAM stubs regrow")
    return problems


def dead_entries():
    """Shift or hole entries written for a part that is already gone in that state."""
    problems, gone = [], ()
    for wear in ORDER:
        gone = gone + tuple(DELTAS[wear].get("gone", ()))
        problems += [f"{wear}: shift entry for gone part {name}" for name in DELTAS[wear].get("shift", {}) if name in gone]
        problems += [f"{wear}: holes entry for gone cloth {name}" for name in DELTAS[wear].get("holes", {}) if CLOTHS[name][0] in gone]
    return problems
