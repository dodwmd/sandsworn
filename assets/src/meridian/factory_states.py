"""Factory layout constants and damage states as data (no Blender imports, so checks run in plain Python).

Each wear state is the previous one plus new damage (structure_states). Keys: gone (part names removed), hinge {part: degrees}
about the part's own pivot, shift {part: (x, y, z)}, wall {station: top height}, pilaster {name: top height}, frame_top
(jamb height, head removed when set), stack_top (shaft height, cap removed when set), smoke (smoke anchors present),
rubble (fallen pieces present). The wall chain runs counter-clockwise from the east edge of the gate bay (station 0) to its
west edge (station 9); every strip stands under exactly one roof section (LID_OF_STRIP).

The bay gate is four leaves that part sideways and telescope into the wall wings beside the opening. The clear opening is
0.94 tile tall (the harvester is 0.89), and no pocket under a 1.4 tile roof could take a lifted door of that height. Each side
has an outer leaf on the gate frame and a leading leaf on the outer leaf, in two layers inside the wall thickness; the poses
are node moves along X.
"""

import structure_states as engine

ORDER = (100, 60, 25, 0)
HALL = (-1.10, 1.10, -0.44, 0.64)
WALL_THICKNESS = 0.14
GATE = (-0.62, 0.62)
FLOOR, GATE_TOP, WALL_TOP = 0.20, 1.14, 1.22
FRAME_WIDTH = 0.08
FLANK_RUN, FLANK_RISE = 0.12, 0.08
LID_TOP = WALL_TOP + FLANK_RISE
PLINTH_OUTSETS, PLINTH_RUN = (0.20, 0.12), 0.18
STACK_CENTRE, STACK_SIZE, STACK_TOP = (0.78, 0.18), 0.28, 1.50
X_AXIS, Y_AXIS = (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)
STATIONS = (
    (0.62, -0.44), (1.10, -0.44), (1.10, 0.64), (0.70, 0.64), (0.62, 0.64),
    (-0.62, 0.64), (-0.70, 0.64), (-1.10, 0.64), (-1.10, -0.44), (-0.62, -0.44),
)
LID_OF_STRIP = (2, 2, 2, 2, 1, 0, 0, 0, 0)
PILASTER_STRIP = {"pilaster_S1": 0, "pilaster_E": 1, "pilaster_N2": 2, "pilaster_N0": 6, "pilaster_S0": 8}
PILASTER_TOP = 1.04
WING_STATIONS = (0, 1, 8, 9)
DOOR_SETBACK, DOOR_LAYER, DOOR_GAP, DOOR_SPILL, DOOR_SINK = 0.05, 0.03, 0.01, 0.03, 0.04
DOOR_LEAVES = {
    "gate_door_w0": (-0.65, -0.31, 0), "gate_door_w1": (-0.31, -0.02, 1),
    "gate_door_e0": (0.31, 0.65, 0), "gate_door_e1": (0.02, 0.31, 1),
}
DOOR_OPEN = {
    "gate_door_w0": (-0.34, 0.0, 0.0), "gate_door_w1": (-0.28, 0.0, 0.0),
    "gate_door_e0": (0.34, 0.0, 0.0), "gate_door_e1": (0.28, 0.0, 0.0),
}
CRANE_TRAVEL = 0.5
NODE_PARTS = (*DOOR_LEAVES, "crane")
PARENT = {
    "gate_door_w0": "gate_frame", "gate_door_w1": "gate_door_w0", "gate_door_e0": "gate_frame", "gate_door_e1": "gate_door_e0",
    "crane": "runway", "runway": "crane_frame", "crane_frame": "roof_1", "vent_0": "roof_0", "vent_1": "roof_0", "stack": "roof_2",
}
ANCHOR_HOSTS = {
    "anchor_crane_hook": "crane", "anchor_gate_dust": "gate_frame", "anchor_spawn": "gate_frame", "anchor_stack_dust": "stack",
    "smoke_hall": "walls", "smoke_break": "walls", "smoke_roof": "roof_1",
}

DELTAS = {
    100: {},
    60: {
        "gone": ("vent_1",),
        "shift": {"gate_door_w0": (-0.02, 0.0, 0.0), "gate_door_e0": (0.02, 0.0, 0.0), "crane": (0.05, 0.0, 0.0), "roof_0": (-0.05, 0.0, 0.05)},
        "pilaster": {"pilaster_N0": 0.80},
    },
    25: {
        "gone": ("roof_0", "vent_0", "pilaster_N0", "pilaster_S0", "side_stair"),
        "hinge": {"roof_2": -6},
        "shift": {"gate_door_w0": (-0.10, 0.0, 0.0), "gate_door_e0": (0.10, 0.0, 0.0), "crane": (0.15, 0.0, 0.0), "roof_2": (0.05, 0.0, 0.08)},
        "wall": {2: 1.10, 3: 1.10, 6: 0.86, 7: 0.66},
        "stack_top": 1.46,
        "smoke": True,
    },
    0: {
        "gone": ("roof_1", "roof_2", "crane_frame", "runway", "crane", "wall_header", "stack", "pilaster_N2", "pilaster_E", "pilaster_S1",
                 *DOOR_LEAVES),
        "wall": {0: 0.52, 1: 0.40, 2: 0.58, 3: 0.46, 4: 0.66, 5: 0.44, 6: 0.34, 7: 0.50, 8: 0.62, 9: 0.42},
        "frame_top": 0.40,
        "rubble": True,
    },
}
STATE = engine.running_states(DELTAS, ORDER)


def axis_of(name):
    return X_AXIS if name.startswith("roof_") else Y_AXIS


def wall_heights(wear):
    given = STATE[wear].get("wall", {})
    return [given.get(i, WALL_TOP) for i in range(len(STATIONS))]


def pilaster_top(wear, name):
    return STATE[wear].get("pilaster", {}).get(name, PILASTER_TOP)


def is_gone(wear, name):
    return name in STATE[wear].get("gone", ())


def door_present(wear):
    return not any(is_gone(wear, leaf) for leaf in DOOR_LEAVES)


def shift_along(wear, name, axis):
    """Own shift of a part on one axis plus that of every part it rides on (the node chain)."""
    total = 0.0
    while name is not None:
        total += STATE[wear].get("shift", {}).get(name, (0.0, 0.0, 0.0))[axis]
        name = PARENT.get(name)
    return total


def open_shift(name):
    """The leaf's full node move from rest, own and parent leaf together (X)."""
    total = 0.0
    while name in DOOR_OPEN:
        total += DOOR_OPEN[name][0]
        name = PARENT[name]
    return total


def regressions():
    return engine.regressions(STATE, ORDER)


def dead_entries():
    return engine.dead_entries(DELTAS, ORDER)


def orphans():
    """Children standing on a part that is gone in that state but still present themselves."""
    return [f"{wear}: {child} stands on gone {parent}" for wear in ORDER for child, parent in PARENT.items()
            if is_gone(wear, parent) and not is_gone(wear, child)]


def jamb_problems():
    """Gate jambs taller than the wall stub beside them at their outer edge (the jamb's wall side would be a hole)."""
    problems = []
    for wear in ORDER:
        heights = wall_heights(wear)
        top = STATE[wear].get("frame_top", GATE_TOP + FRAME_WIDTH)
        for x, (a, b), (xa, xb) in ((GATE[0] - FRAME_WIDTH, (8, 9), (HALL[0], GATE[0])), (GATE[1] + FRAME_WIDTH, (1, 0), (HALL[1], GATE[1]))):
            wall = heights[a] + (heights[b] - heights[a]) * (x - xa) / (xb - xa)
            if wall < top - 1e-9:
                problems.append(f"{wear}: jamb at x {x} is {top}, the wall beside it {wall:.3f}")
    return problems


def pocket_problems():
    """The door leaves slide into the wall wings beside the gate: while a door is present the wings stay at the door top."""
    return [
        f"{wear}: wall station {i} is {heights[i]}, under the door top {GATE_TOP}"
        for wear in ORDER if door_present(wear)
        for heights in (wall_heights(wear),) for i in WING_STATIONS if heights[i] < GATE_TOP
    ]


def buried_pilasters():
    """Pilasters taller than the wall strip they stand against (their wall face would be a hole)."""
    heights = {wear: wall_heights(wear) for wear in ORDER}
    return [
        f"{wear}: {name} top {pilaster_top(wear, name)} over wall {min(heights[wear][strip:strip + 2])}"
        for wear in ORDER for name, strip in PILASTER_STRIP.items()
        if not is_gone(wear, name) and pilaster_top(wear, name) > min(heights[wear][strip:strip + 2])
    ]
