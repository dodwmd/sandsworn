"""Barracks layout constants, supports and damage states as data (no Blender imports, so checks run in plain Python).

Each wear state is the previous one plus new damage (structure_states). Keys: gone (part names removed), shift {part: (x, y, z)}
node move, wall {station: top height}, pilaster {name: top height}, pier {name: top height}, frame_top (jamb height, head removed
when set), stack_top (shaft height, cap removed when set), smoke (smoke anchors present), rubble (fallen pieces present).
The wall chain runs counter-clockwise from the east edge of the gate bay (station 0) to its west edge (station 6); every strip
stands under exactly one roof half (LID_OF_STRIP). No roof half is ever moved, tilted or lifted: it sits on the wall tops or it is
gone, and the wall tops under a present half stay at WALL_TOP. SUPPORTS declares what every part stands on in every state (the
checks measure it on the GLBs), and a part whose support is gone must be gone too (`orphans`).

The entry faces south. Two door leaves part sideways into the wall wings (a pair laps 0.05 tile in two layers inside the wall
thickness); the opening is 0.60 wide and 0.94 clear, the shipped infantry is 0.41 wide and 0.90 tall. The deep canopy rests on two
piers and on nothing else: it keeps 0.04 tile off the frame and the roof.
"""

import structure_states as engine

ORDER = (100, 60, 25, 0)
HALL = (-0.72, 0.72, -0.36, 0.72)
WALL_THICKNESS = 0.14
GATE = (-0.30, 0.30)
FLOOR, GATE_TOP = 0.16, 1.10
FRAME_WIDTH, FRAME_PROUD = 0.10, 0.07
WALL_TOP = GATE_TOP + FRAME_WIDTH
FLANK_RUN, FLANK_RISE, EAVE = 0.14, 0.06, 0.04
LID_TOP = WALL_TOP + FLANK_RISE
PLINTH_OUTSETS, PLINTH_RUN = (0.12, 0.06), 0.20
JOINT_X = 0.0
JAMB_X = GATE[1] + FRAME_WIDTH
STATIONS = (
    (GATE[1], -0.36), (JAMB_X, -0.36), (0.72, -0.36), (0.72, 0.72), (JOINT_X, 0.72), (-0.72, 0.72), (-0.72, -0.36), (-JAMB_X, -0.36),
    (GATE[0], -0.36),
)
EAST_WING, WEST_WING = (0, 1, 2), (8, 7, 6)
LID_OF_STRIP = (1, 1, 1, 1, 0, 0, 0, 0)
ROOFS = ("roof_0", "roof_1")
RIB_SITES = {"rib_0": (-0.46, "roof_0"), "rib_1": (-0.18, "roof_0"), "rib_2": (0.18, "roof_1")}
RIB_HALF, RIB_HEIGHT, RIB_Y = 0.05, 0.07, (-0.16, 0.52)
STACK_CENTRE, STACK_SIZE, STACK_TOP = (0.50, 0.40), 0.20, 1.48
GUY_SITES = ((0.32, 0.52), (0.56, 0.08))
PILASTER_SITES = {"pilaster_N0": ("N", -0.40), "pilaster_N1": ("N", 0.40), "pilaster_E": ("E", 0.18), "pilaster_W": ("W", 0.18)}
PILASTER_STRIP = {"pilaster_N0": 4, "pilaster_N1": 3, "pilaster_E": 2, "pilaster_W": 5}
PILASTER_TOP = 1.02
PIER_SITES = {"pier_w": (-0.56, -0.42), "pier_e": (0.42, 0.56)}
PIER_Y, PIER_TOP = (-0.84, -0.72), 1.24
CANOPY = (-0.60, 0.60, -0.86, -0.44)
CANOPY_Z = (PIER_TOP, PIER_TOP + 0.10)
DOOR_SETBACK, DOOR_LAYER, DOOR_GAP, DOOR_SPILL, DOOR_SINK = 0.03, 0.025, 0.01, 0.03, 0.04
DOOR_LEAVES = {"gate_door_w": (-0.33, 0.025, 0), "gate_door_e": (-0.025, 0.33, 1)}
DOOR_OPEN = {"gate_door_w": (-0.335, 0.0, 0.0), "gate_door_e": (0.335, 0.0, 0.0)}
NODE_PARTS = tuple(DOOR_LEAVES)
PARENT = {
    "gate_door_w": "gate_frame", "gate_door_e": "gate_frame", "rib_0": "roof_0", "rib_1": "roof_0", "rib_2": "roof_1",
    "stack": "roof_1", "guy_anchors": "roof_1",
}
ANCHOR_HOSTS = {
    "anchor_gate_dust": "gate_frame", "anchor_spawn": "gate_frame", "anchor_stack_dust": "stack",
    "smoke_hall": "walls", "smoke_break": "walls", "smoke_roof": "roof_1",
}
SUPPORTS = {
    "walls": ("plinth",), "wall_header": ("walls",), "gate_frame": ("plinth", "walls"), "roof_0": ("walls", "wall_header"),
    "roof_1": ("walls", "wall_header"), "rib_0": ("roof_0",), "rib_1": ("roof_0",), "rib_2": ("roof_1",), "stack": ("roof_1",),
    "guy_anchors": ("roof_1",), "pier_w": ("footing",), "pier_e": ("footing",), "canopy": ("pier_w", "pier_e"),
    "pilaster_N0": ("plinth",), "pilaster_N1": ("plinth",), "pilaster_E": ("plinth",), "pilaster_W": ("plinth",),
    "plinth": ("footing",), "rubble_stump": ("plinth",), "rubble_0": ("plinth",), "rubble_1": ("plinth",), "rubble_2": ("plinth",),
}
GUIDED = {"gate_door_w": ("walls", "plinth"), "gate_door_e": ("walls", "plinth")}

DELTAS = {
    100: {},
    60: {
        "gone": ("rib_1",),
        "shift": {"gate_door_w": (-0.01, 0.0, 0.0), "gate_door_e": (0.01, 0.0, 0.0)},
        "pilaster": {"pilaster_N0": 0.82},
        "stack_top": 1.46,
    },
    25: {
        "gone": ("roof_0", "rib_0", "pilaster_N0", "pilaster_W"),
        "shift": {"gate_door_w": (-0.10, 0.0, 0.0), "gate_door_e": (0.10, 0.0, 0.0)},
        "wall": {5: 0.78, 6: 1.10},
        "stack_top": 1.42,
        "smoke": True,
    },
    0: {
        "gone": ("roof_1", "rib_2", "stack", "guy_anchors", "wall_header", "canopy", "pilaster_N1", "pilaster_E", *DOOR_LEAVES),
        "wall": {0: 0.60, 1: 0.56, 2: 0.50, 3: 0.66, 4: 0.46, 5: 0.40, 6: 0.54, 7: 0.52, 8: 0.46},
        "pier": {"pier_w": 0.42, "pier_e": 0.30},
        "frame_top": 0.40,
        "rubble": True,
    },
}
STATE = engine.running_states(DELTAS, ORDER)
RUBBLE_PARTS = ("rubble_stump", "rubble_0", "rubble_1", "rubble_2")


def is_gone(wear, name):
    return name in STATE[wear].get("gone", ())


def wall_heights(wear):
    given = STATE[wear].get("wall", {})
    return [given.get(i, WALL_TOP) for i in range(len(STATIONS))]


def pilaster_top(wear, name):
    return STATE[wear].get("pilaster", {}).get(name, PILASTER_TOP)


def pier_top(wear, name):
    return STATE[wear].get("pier", {}).get(name, PIER_TOP)


def door_present(wear):
    return not any(is_gone(wear, leaf) for leaf in DOOR_LEAVES)


def own_shift(wear, name):
    return STATE[wear].get("shift", {}).get(name, (0.0, 0.0, 0.0))


def regressions():
    return engine.regressions(STATE, ORDER)


def dead_entries():
    return engine.dead_entries(DELTAS, ORDER)


def present(wear):
    names = set(SUPPORTS) | set(GUIDED) | set(PARENT) | set(DOOR_LEAVES) | {"footing", "plinth", "walls"}
    return {name for name in names if not is_gone(wear, name) and (wear == 0 or name not in RUBBLE_PARTS)}


def orphans():
    """Parts that stand on, ride on or are guided by a part that is gone in that state while they are not."""
    problems = []
    for wear in ORDER:
        held = {**SUPPORTS, **GUIDED, **{child: (parent,) for child, parent in PARENT.items()}}
        for name in present(wear):
            problems += [f"{wear}: {name} rests on gone {base}" for base in held.get(name, ()) if is_gone(wear, base)]
    return problems


def covered(wear, strip):
    return not is_gone(wear, f"roof_{LID_OF_STRIP[strip]}")


def covered_wall_problems():
    """A wall strip under a present roof half keeps the full wall top at both of its stations (the roof sits flat on it)."""
    problems = []
    for wear in ORDER:
        heights = wall_heights(wear)
        for strip in range(len(LID_OF_STRIP)):
            if covered(wear, strip) and min(heights[strip], heights[strip + 1]) < WALL_TOP - 1e-9:
                problems.append(f"{wear}: strip {strip} is under a roof but stands at {min(heights[strip], heights[strip + 1])}")
    return problems


def pier_problems():
    """A canopy stays on two piers that reach it while it is present."""
    return [f"{wear}: canopy on a pier of top {pier_top(wear, name)}" for wear in ORDER if not is_gone(wear, "canopy")
            for name in PIER_SITES if pier_top(wear, name) < PIER_TOP - 1e-9]


def wing_top(wear, x):
    """Height of the south wall wing beside the gate at x, between its stations."""
    heights = wall_heights(wear)
    wing = EAST_WING if x > 0 else WEST_WING
    for a, b in zip(wing, wing[1:]):
        xa, xb = STATIONS[a][0], STATIONS[b][0]
        if min(xa, xb) - 1e-9 <= x <= max(xa, xb) + 1e-9:
            return heights[a] + (heights[b] - heights[a]) * (x - xa) / (xb - xa)
    return heights[wing[-1]]


def pocket_problems():
    """The door leaves slide into the wall wings beside the gate: while a door is present the wing stays at the door top."""
    problems = []
    for wear in ORDER:
        if not door_present(wear):
            continue
        for name, (x0, x1, _) in DOOR_LEAVES.items():
            travel = DOOR_OPEN[name][0]
            far = (x1 if travel > 0 else x0) + travel
            top = wing_top(wear, far)
            if top < GATE_TOP - 1e-9:
                problems.append(f"{wear}: the wing over {name} at x {far:.2f} is {top:.3f}, under the door top {GATE_TOP}")
    return problems


def jamb_problems():
    """Gate jambs taller than the wall stub beside them at their outer edge (the jamb's wall side would be a hole)."""
    problems = []
    for wear in ORDER:
        top = STATE[wear].get("frame_top", GATE_TOP + FRAME_WIDTH)
        for station in (1, 7):
            if wall_heights(wear)[station] < top - 1e-9:
                problems.append(f"{wear}: jamb {top} over the wall {wall_heights(wear)[station]} at station {station}")
    return problems


def buried_pilasters():
    """Pilasters taller than the wall strip they stand against (their wall face would be a hole)."""
    heights = {wear: wall_heights(wear) for wear in ORDER}
    return [
        f"{wear}: {name} top {pilaster_top(wear, name)} over wall {min(heights[wear][strip:strip + 2])}"
        for wear in ORDER for name, strip in PILASTER_STRIP.items()
        if not is_gone(wear, name) and pilaster_top(wear, name) > min(heights[wear][strip:strip + 2])
    ]


def table_problems():
    found = regressions() + dead_entries() + orphans() + covered_wall_problems() + pier_problems()
    return found + pocket_problems() + jamb_problems() + buried_pilasters()
