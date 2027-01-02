"""Yard layout constants, supports and damage states as data (no Blender imports, so checks run in plain Python).

Each wear state is the previous one plus new damage (structure_states). Keys: gone (part names removed), shift {part: (x, y, z)}
node move, wall {station: top height}, bastion {name: top height}, frame_top (jamb height, head removed when set), smoke (smoke
anchors present), rubble (fallen pieces present). The keep wall chain runs counter-clockwise from the east edge of the gate bay
(station 0) to its west edge (station 8); every strip stands under exactly one roof half (LID_OF_STRIP). No roof half is ever
moved, tilted or lifted: it sits on the wall tops or it is gone, and the wall tops under a present half stay at WALL_TOP.
SUPPORTS declares what every part stands on in every state (the checks measure it on the GLBs), and a part whose support is gone
must be gone too (`orphans`).

The keep (2 x 2 tile hall) stands on a two-step plinth that reaches out to the four corner bastions. A bastion is two boxes: a
side block against the east or west keep wall and a corner block beyond the keep corner; its top never rises over the wall it
leans on (`bastion_problems`). The entry faces south: two door leaves part sideways into the wall wings (a pair laps 0.06 tile in
two layers inside the wall thickness, and still 0.04 with the damaged state's 0.01 shift, so no ray threads between the layers); the opening is 0.72 wide and 0.92 clear, the shipped infantry is 0.41 wide and 0.90 tall.
The two jib cranes stand on the front bastions and turn about their mast axis (node rotation, CRANE_SWING degrees either way),
the jib pointing outboard with a hook hanging from its tip; a crane is gone when its bastion falls. Vents stand on the roof
flats, corbels under the eave.
"""

import structure_states as engine

ORDER = (100, 60, 25, 0)
FOOTPRINT_HALF = 1.5
KEEP = (-0.92, 0.92, -0.92, 0.92)
PLINTH_HALL = (-1.20, 1.20, -1.04, 1.20)
WALL_THICKNESS = 0.14
GATE = (-0.36, 0.36)
FLOOR, GATE_TOP = 0.20, 1.12
FRAME_WIDTH, FRAME_PROUD = 0.08, 0.07
WALL_TOP = GATE_TOP + FRAME_WIDTH
FLANK_RUN, FLANK_RISE, EAVE = 0.12, 0.05, 0.04
LID_TOP = WALL_TOP + FLANK_RISE
PLINTH_OUTSETS, PLINTH_RUN = (0.12, 0.06), 0.16
JOINT_X = 0.0
JAMB_X = GATE[1] + FRAME_WIDTH
STATIONS = (
    (GATE[1], KEEP[2]), (JAMB_X, KEEP[2]), (KEEP[1], KEEP[2]), (KEEP[1], KEEP[3]), (JOINT_X, KEEP[3]), (KEEP[0], KEEP[3]),
    (KEEP[0], KEEP[2]), (-JAMB_X, KEEP[2]), (GATE[0], KEEP[2]),
)
EAST_WING, WEST_WING = (0, 1, 2), (8, 7, 6)
LID_OF_STRIP = (1, 1, 1, 1, 0, 0, 0, 0)
ROOFS = ("roof_0", "roof_1")
BASTION_TOP = 1.06
BASTION_LEAN = 0.32
BASTION_SITES = {"bastion_ne": (1, 1), "bastion_se": (1, -1), "bastion_nw": (-1, 1), "bastion_sw": (-1, -1)}
LANTERN_CENTRE, LANTERN_BASE, LANTERN_TOP = (0.36, 0.30), 0.60, 1.40
CRANE_SITES = {"crane_0": ((-1.06, -0.76), -1, "bastion_sw"), "crane_1": ((1.06, -0.76), 1, "bastion_se")}
CRANE_MAST, CRANE_MAST_TOP = 0.10, BASTION_TOP + 0.24
CRANE_ARM = (0.42, 0.12, 0.08)
CRANE_TAIL = 0.08
CRANE_CABLE, CRANE_BLOCK = (0.025, 0.08), (0.08, 0.10)
CRANE_MIN_HEIGHT, CRANE_MIN_CLEAR = 0.30, 0.10
VENT_SITES = {"vents_0": ("roof_0", ((-0.50, 0.50), (-0.22, 0.50))), "vents_1": ("roof_1", ((0.30, -0.50), (0.58, -0.50)))}
VENT_SIZE, VENT_HEIGHT, VENT_GRILLE, VENT_GRILLE_PROUD = (0.16, 0.12), 0.11, 0.04, 0.04
CORBEL_SIZE, CORBEL_BOTTOM = (0.10, 0.04), 1.08
CORBEL_SITES = {
    "E": (0.92, "L", (-0.50, -0.25, 0.0, 0.25, 0.50)),
    "W": (-0.92, "R", (-0.50, -0.25, 0.0, 0.25, 0.50)),
    "N": (0.92, "K", (-0.70, -0.42, -0.14, 0.14, 0.42, 0.70)),
}
CRANE_SWING = 20.0
BANNER_SITES = {"banner_w": (-0.80, -0.56), "banner_e": (0.56, 0.80)}
BANNER_Z, BANNER_PROUD = (0.44, 1.02), 0.05
DOOR_SETBACK, DOOR_LAYER, DOOR_GAP, DOOR_SINK = 0.03, 0.025, 0.01, 0.04
DOOR_LEAVES = {"gate_door_w": (-0.40, 0.03, 0), "gate_door_e": (-0.03, 0.40, 1)}
DOOR_OPEN = {"gate_door_w": (-0.40, 0.0, 0.0), "gate_door_e": (0.40, 0.0, 0.0)}
CRANES = tuple(CRANE_SITES)
NODE_PARTS = (*DOOR_LEAVES, *CRANES)
PARENT = {"lantern": "roof_1", "crane_0": "bastion_sw", "crane_1": "bastion_se", "gate_door_w": "gate_frame", "gate_door_e": "gate_frame"}
ANCHOR_HOSTS = {
    "anchor_gate_dust": "gate_frame", "anchor_spawn": "gate_frame", "anchor_lantern_dust": "lantern",
    "smoke_hall": "walls", "smoke_break": "walls", "smoke_roof": "roof_1",
}
SUPPORTS = {
    "walls": ("plinth",), "wall_header": ("walls",), "gate_frame": ("plinth", "walls"), "roof_0": ("walls", "wall_header"),
    "roof_1": ("walls", "wall_header"), "lantern": ("roof_1",), "crane_0": ("bastion_sw",), "crane_1": ("bastion_se",),
    "vents_0": ("roof_0",), "vents_1": ("roof_1",), "corbels": ("walls",),
    "banner_w": ("walls",), "banner_e": ("walls",), "plinth": ("footing",),
    **{name: ("plinth",) for name in BASTION_SITES},
    "rubble_stump": ("plinth",), "rubble_0": ("plinth",), "rubble_1": ("plinth",), "rubble_2": ("plinth",),
}
GUIDED = {"gate_door_w": ("walls", "plinth"), "gate_door_e": ("walls", "plinth")}

DELTAS = {
    100: {},
    60: {
        "gone": ("crane_1",),
        "shift": {"gate_door_w": (-0.01, 0.0, 0.0), "gate_door_e": (0.01, 0.0, 0.0)},
        "bastion": {"bastion_se": 0.90},
    },
    25: {
        "gone": ("roof_0", "crane_0", "banner_w", "vents_0", "corbels"),
        "shift": {"gate_door_w": (-0.10, 0.0, 0.0), "gate_door_e": (0.10, 0.0, 0.0)},
        "wall": {5: 0.78, 6: 1.12},
        "bastion": {"bastion_nw": 0.66, "bastion_sw": 0.74},
        "smoke": True,
    },
    0: {
        "gone": ("roof_1", "lantern", "vents_1", "wall_header", "banner_e", *DOOR_LEAVES),
        "wall": {0: 0.60, 1: 0.56, 2: 0.50, 3: 0.66, 4: 0.46, 5: 0.40, 6: 0.54, 7: 0.52, 8: 0.46},
        "bastion": {"bastion_ne": 0.44, "bastion_se": 0.36, "bastion_nw": 0.34, "bastion_sw": 0.36},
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


def bastion_top(wear, name):
    return STATE[wear].get("bastion", {}).get(name, BASTION_TOP)


def door_present(wear):
    return not any(is_gone(wear, leaf) for leaf in DOOR_LEAVES)


def own_shift(wear, name):
    return STATE[wear].get("shift", {}).get(name, (0.0, 0.0, 0.0))


def regressions():
    return engine.regressions(STATE, ORDER) + [
        f"{a}->{b}: bastion {name} rises" for a, b in zip(ORDER, ORDER[1:]) for name in BASTION_SITES if bastion_top(b, name) > bastion_top(a, name)
    ]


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


def side_wall_top(wear, side, y):
    """Height of the east (side 1) or west (side -1) keep wall at y; the east wall runs stations 2 to 3, the west 5 to 6."""
    heights = wall_heights(wear)
    first, second = (2, 3) if side > 0 else (6, 5)
    (_, y0), (_, y1) = STATIONS[first], STATIONS[second]
    return heights[first] + (heights[second] - heights[first]) * (y - y0) / (y1 - y0)


def lean_range(sy):
    """The y range of a bastion's side block along the keep wall, from its corner end to the inner end."""
    return sorted((sy * KEEP[3], sy * (KEEP[3] - BASTION_LEAN)))


def bastion_problems():
    """A bastion never stands over the keep wall it leans on (its wall side is open), in any state."""
    problems = []
    for wear in ORDER:
        for name, (sx, sy) in BASTION_SITES.items():
            lowest = min(side_wall_top(wear, sx, y) for y in lean_range(sy))
            if bastion_top(wear, name) > lowest + 1e-9:
                problems.append(f"{wear}: {name} top {bastion_top(wear, name)} over the wall {lowest:.3f}")
    return problems


def crane_problems():
    """A crane mast stands on the side block of its bastion while that bastion is whole, and its jib stays inside the footprint."""
    problems = []
    for name, ((x, y), direction, bastion) in CRANE_SITES.items():
        sx, sy = BASTION_SITES[bastion]
        (x_low, x_high), (y_low, y_high) = sorted((sx * KEEP[1], sx * PLINTH_HALL[1])), lean_range(sy)
        half = CRANE_MAST / 2
        if not (x_low <= x - half and x + half <= x_high and y_low <= y - half and y + half <= y_high):
            problems.append(f"{name} mast at ({x}, {y}) is off the side block of {bastion}")
        if abs(x + direction * CRANE_ARM[0]) > FOOTPRINT_HALF:
            problems.append(f"{name} jib ends outside the 3 x 3 footprint")
        problems += [f"{wear}: {name} stands on {bastion} at {bastion_top(wear, bastion)}" for wear in ORDER if not is_gone(wear, name) and bastion_top(wear, bastion) < BASTION_TOP]
    return problems


def table_problems():
    found = regressions() + dead_entries() + orphans() + covered_wall_problems() + pocket_problems()
    return found + jamb_problems() + bastion_problems() + crane_problems()
