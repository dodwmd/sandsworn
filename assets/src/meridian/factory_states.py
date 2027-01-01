"""Factory layout constants and damage states as data (no Blender imports, so checks run in plain Python).

Each wear state is the previous one plus new damage (structure_states). Keys: gone (part names removed), hinge {part: degrees}
about the part's own pivot, shift {part: (x, y, z)}, wall {station: top height}, pilaster {name: top height}, frame_top
(jamb height, head removed when set), stack_top (shaft height, cap removed when set), smoke (smoke anchors present),
rubble (fallen pieces present). The wall chain runs counter-clockwise from the east edge of the gate bay (station 0) to its
west edge (station 10); every strip stands under exactly one roof section (LID_OF_STRIP). The middle roof section spans the gate
and its frame jambs (to x = JOINT), so the side sections begin where the jamb ends.

A roof section is never lifted or shifted. It is settled, or it sags: it hinges about the bottom edge it shares with the middle
section and its free end drops onto the walls, the wall tops under it follow its underside (`seat_height`). The state declares
that support for every moved roof (`roof_support_problems` fails otherwise) and factory_roofs measures it on the GLBs. The section is cut
LID_REACH long at its free end, so the turned end lands on the wall's outer face instead of short of it. The pose keys `rests` and
`hinges_on` (structure_pose) declare that contact and that hinge wedge as designed.

The bay gate is four leaves that part sideways and telescope into the wall wings beside the opening. The clear opening is
0.92 tile tall (the harvester is 0.89), and no pocket under a 1.4 tile roof could take a lifted door of that height. Each side
has an outer leaf on the gate frame and a leading leaf on the outer leaf. The leaves hang in three layers inside the wall
thickness (the west outer leaf in front, the west leading leaf and the east outer leaf in the middle, the east leading leaf
behind) and lap 0.03 tile over the next leaf at every joint. Every pair that laps sits one layer (0.01) apart, so no ray up to 60
degrees off the gate normal gets between them (factory_gate); the poses are node moves along X.
"""

import math

import structure_states as engine

ORDER = (100, 60, 25, 0)
HALL = (-1.10, 1.10, -0.44, 0.64)
WALL_THICKNESS = 0.14
GATE = (-0.62, 0.62)
FLOOR, GATE_TOP, WALL_TOP = 0.20, 1.12, 1.22
FRAME_WIDTH = 0.10
JOINT = GATE[1] + FRAME_WIDTH
FLANK_RUN, FLANK_RISE = 0.10, 0.06
LID_TOP = WALL_TOP + FLANK_RISE
PLINTH_OUTSETS, PLINTH_RUN = (0.20, 0.12), 0.18
STACK_CENTRE, STACK_SIZE, STACK_TOP = (0.85, 0.18), 0.24, 1.50
Y_AXIS = (0.0, 1.0, 0.0)
ROOFS = ("roof_0", "roof_1", "roof_2")
SAGGING_ROOF = "roof_2"
STATIONS = (
    (0.62, -0.44), (JOINT, -0.44), (1.10, -0.44), (1.10, 0.64), (JOINT, 0.64), (-JOINT, 0.64),
    (-0.80, 0.64), (-1.10, 0.64), (-1.10, -0.44), (-JOINT, -0.44), (-0.62, -0.44),
)
LID_OF_STRIP = (1, 2, 2, 2, 1, 0, 0, 0, 0, 1)
PILASTER_STRIP = {"pilaster_S1": 1, "pilaster_E": 2, "pilaster_N2": 3, "pilaster_N0": 6, "pilaster_S0": 8}
PILASTER_TOP = 1.04
EAST_WING, WEST_WING = (0, 1, 2), (10, 9, 8)
DOOR_SETBACK, DOOR_LAYER, DOOR_GAP, DOOR_SPILL, DOOR_SINK = 0.03, 0.025, 0.01, 0.03, 0.04
DOOR_LEAVES = {
    "gate_door_w0": (-0.65, -0.31, 0), "gate_door_w1": (-0.34, 0.03, 1),
    "gate_door_e0": (0.31, 0.65, 1), "gate_door_e1": (-0.03, 0.34, 2),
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

SAG_DEGREES = 14
LID_REACH = (HALL[1] - JOINT) * (1 / math.cos(math.radians(SAG_DEGREES)) - 1)

DELTAS = {
    100: {},
    60: {
        "gone": ("vent_1",),
        "shift": {"gate_door_w0": (-0.02, 0.0, 0.0), "gate_door_e0": (0.02, 0.0, 0.0), "crane": (0.05, 0.0, 0.0)},
        "pilaster": {"pilaster_N0": 0.80},
    },
    25: {
        "gone": ("roof_0", "vent_0", "pilaster_N0", "pilaster_S0", "side_stair"),
        "hinge": {SAGGING_ROOF: SAG_DEGREES},
        "rests": {SAGGING_ROOF: ("walls",)},
        "hinges_on": {SAGGING_ROOF: ("roof_1",)},
        "shift": {"gate_door_w0": (-0.10, 0.0, 0.0), "gate_door_e0": (0.10, 0.0, 0.0), "crane": (0.15, 0.0, 0.0)},
        "wall": {6: 0.86, 7: 0.66},
        "stack_top": 1.46,
        "smoke": True,
    },
    0: {
        "gone": ("roof_1", "roof_2", "crane_frame", "runway", "crane", "wall_header", "stack", "pilaster_N2", "pilaster_E", "pilaster_S1",
                 *DOOR_LEAVES),
        "wall": {0: 0.52, 1: 0.46, 2: 0.40, 3: 0.58, 4: 0.56, 5: 0.44, 6: 0.34, 7: 0.50, 8: 0.62, 9: 0.50, 10: 0.42},
        "frame_top": 0.40,
        "rubble": True,
    },
}
STATE = engine.running_states(DELTAS, ORDER)


def axis_of(name):
    return Y_AXIS


def sag_drop(wear, x):
    """How far the sagged roof's underside is below its rest height at x (it turns about the joint edge at x = JOINT)."""
    state = STATE[wear]
    degrees = state.get("hinge", {}).get(SAGGING_ROOF, 0.0)
    if "walls" not in state.get("rests", {}).get(SAGGING_ROOF, ()):
        return 0.0
    return max(0.0, x - JOINT) * math.tan(math.radians(degrees))


def seat_height(wear, x):
    """Height of the roof underside at x: where a wall top must end to meet the roof above it."""
    return WALL_TOP - sag_drop(wear, x)


def wall_heights(wear):
    given = STATE[wear].get("wall", {})
    return [given.get(i, seat_height(wear, STATIONS[i][0])) for i in range(len(STATIONS))]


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


def roof_support_problems():
    """A moved roof only hinges (never a lift or a shift) on a neighbour, rests on walls cut to its underside, and is the one roof
    whose walls `seat_height` follows."""
    problems = []
    for wear in ORDER:
        state = STATE[wear]
        for roof in ROOFS:
            if is_gone(wear, roof) or not (state.get("hinge", {}).get(roof) or roof in state.get("shift", {})):
                continue
            problems += [f"{wear}: {roof} {why}" for why in roof_faults(state, roof)]
    return problems


def roof_faults(state, roof):
    faults = ["is shifted, a roof only hinges"] if roof in state.get("shift", {}) else []
    faults += [] if "walls" in state.get("rests", {}).get(roof, ()) else ["rests on no walls"]
    faults += [] if state.get("hinges_on", {}).get(roof) else ["hinges on no neighbour"]
    faults += [] if roof == SAGGING_ROOF else ["has no wall cut to its underside"]
    return faults


def jamb_problems():
    """Gate jambs taller than the wall stub beside them at their outer edge (the jamb's wall side would be a hole)."""
    problems = []
    for wear in ORDER:
        heights = wall_heights(wear)
        top = STATE[wear].get("frame_top", GATE_TOP + FRAME_WIDTH)
        for x, station in ((GATE[0] - FRAME_WIDTH, 9), (GATE[1] + FRAME_WIDTH, 1)):
            if heights[station] < top - 1e-9:
                problems.append(f"{wear}: jamb at x {x} is {top}, the wall beside it {heights[station]:.3f}")
    return problems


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
            travel = open_shift(name)
            far = (x1 if travel > 0 else x0) + travel
            top = wing_top(wear, far)
            if top < GATE_TOP - 1e-9:
                problems.append(f"{wear}: the wing over {name} at x {far:.2f} is {top:.3f}, under the door top {GATE_TOP}")
    return problems


def buried_pilasters():
    """Pilasters taller than the wall strip they stand against (their wall face would be a hole)."""
    heights = {wear: wall_heights(wear) for wear in ORDER}
    return [
        f"{wear}: {name} top {pilaster_top(wear, name)} over wall {min(heights[wear][strip:strip + 2])}"
        for wear in ORDER for name, strip in PILASTER_STRIP.items()
        if not is_gone(wear, name) and pilaster_top(wear, name) > min(heights[wear][strip:strip + 2])
    ]
