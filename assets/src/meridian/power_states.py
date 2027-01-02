"""Power plant layout constants, supports and damage states as data (no Blender imports, so checks run in plain Python).

Each wear state is the previous one plus new damage (structure_states). Keys: gone (part names removed), wall {station: top
height}, stack {name: broken top height}, frame_top (jamb height, head removed when set), smoke (smoke anchors present), rubble
(fallen pieces present). Nothing moves: the plant has one closed service door and no animated node, so no part carries a node
transform. The hall wall chain runs counter-clockwise from the east edge of the door (station 0) to its west edge (station 8);
every strip stands under exactly one roof half (LID_OF_STRIP) and the wall tops under a present half stay at WALL_TOP.
SUPPORTS declares what every part stands on in every state (the checks measure it on the GLBs), REQUIRED what a part must also touch
one by one (a corbel touches its roof half as well as its wall), and a part whose support is gone must be gone too (`orphans`).

The hall (1.08 x 0.92 tile) stands on a two-step plinth inside the 2 x 2 footing. The turbine housing lies along Y on a bed on the
west roof half, the double stack stands on the east half (the leeward side), a coolant duct runs along the east plinth margin, a
transformer stands on the west margin and the battery cabinets against the north wall. Corbels carry each roof half's eave.
"""

import structure_states as engine

ORDER = (100, 60, 25, 0)
FOOTPRINT_HALF = 1.0
KEEP = (-0.54, 0.54, -0.40, 0.52)
PLINTH_HALL = (-0.72, 0.72, -0.58, 0.72)
WALL_THICKNESS = 0.10
GATE = (-0.19, 0.19)
FLOOR, GATE_TOP = 0.18, 0.58
FRAME_WIDTH, FRAME_PROUD = 0.06, 0.05
WALL_TOP = GATE_TOP + FRAME_WIDTH
FLANK_RUN, FLANK_RISE, EAVE = 0.10, 0.04, 0.03
LID_TOP = WALL_TOP + FLANK_RISE
PLINTH_OUTSETS, PLINTH_RUN = (0.12, 0.06), 0.12
JOINT_X = 0.0
JAMB_X = GATE[1] + FRAME_WIDTH
STATIONS = (
    (GATE[1], KEEP[2]), (JAMB_X, KEEP[2]), (KEEP[1], KEEP[2]), (KEEP[1], KEEP[3]), (JOINT_X, KEEP[3]), (KEEP[0], KEEP[3]),
    (KEEP[0], KEEP[2]), (-JAMB_X, KEEP[2]), (GATE[0], KEEP[2]),
)
LID_OF_STRIP = (1, 1, 1, 1, 0, 0, 0, 0)
ROOFS = ("roof_0", "roof_1")
DOOR_SETBACK, DOOR_LAYER, DOOR_SINK, DOOR_REACH = 0.015, 0.025, 0.04, 0.04
TURBINE_AXIS_X, TURBINE_RADIUS, TURBINE_SPAN = -0.235, 0.13, (-0.16, 0.32)
TURBINE_ENDS = ((0.05, 0.085), (0.025, 0.045), (0.04, 0.045))
BED_HEIGHT = 0.05
STACK_SITES = {"stack_0": (0.19, -0.13), "stack_1": (0.19, 0.27)}
STACK_TOP = 0.99
STACK_BASE_RADIUS, STACK_SHAFT_RADIUS, STACK_CAP_RADIUS = 0.15, 0.110, 0.165
STACK_PROFILE = (
    (0.05, 0.150, 0.150, False), (0.03, 0.150, 0.138, False), (0.01, 0.138, 0.146, False), (0.02, 0.146, 0.146, False),
    (0.01, 0.146, 0.138, False), (0.03, 0.138, 0.126, False), (0.01, 0.126, 0.134, False), (0.02, 0.134, 0.134, False),
    (0.01, 0.134, 0.126, False), (0.03, 0.126, 0.110, False), (0.06, 0.110, 0.165, True), (0.03, 0.165, 0.165, True),
)
STACK_MIN_HEIGHT = 0.10
VENT_SITES = ((-0.04, -0.15), (-0.04, 0.05), (-0.04, 0.25))
VENT_SIZE, VENT_HEIGHT, VENT_CAP, VENT_GRILLE_PROUD = (0.06, 0.12), 0.09, 0.01, 0.04
GUY_SITES = ((0.43, -0.24), (0.43, 0.10), (0.43, 0.40))
PIPE_X, PIPE_WIDTH, PIPE_HEIGHT, PIPE_SPAN = 0.63, 0.08, 0.12, (-0.30, 0.40)
PIPE_FLANGES, PIPE_FLANGE_WIDTH, PIPE_FLANGE_PROUD = (-0.20, 0.12, 0.32), 0.03, 0.012
PIPE_RISERS, PIPE_RISER_WIDTH, PIPE_RISER_HEIGHT = (-0.12, 0.24), 0.05, 0.22
VALVE_TIERS = ((0.03, 0.02, 0.02), (0.012, 0.02, 0.04), (0.012, 0.04, 0.04), (0.012, 0.04, 0.02))
VALVE_SEGMENTS = 8
CABINET_SITES = {"cabinets_0": (-0.52, -0.04), "cabinets_1": (0.04, 0.52)}
CABINET_DEPTH, CABINET_HEIGHT, CABINET_GAP = 0.18, 0.22, 0.04
CABINET_HOOD = (0.10, 0.10, 0.04)
TRANSFORMER_BODY, TRANSFORMER_Y, TRANSFORMER_HEIGHT = (-0.66, -0.58), (-0.20, 0.20), 0.20
TRANSFORMER_FINS, TRANSFORMER_FIN_DEPTH, TRANSFORMER_FIN_WIDTH, TRANSFORMER_FIN_HEIGHT = (-0.16, -0.08, 0.0, 0.08, 0.16), 0.045, 0.03, 0.16
TRANSFORMER_BUSHINGS, TRANSFORMER_BUSHING_RADIUS, TRANSFORMER_BUSHING_HEIGHT = (-0.12, 0.12), 0.025, 0.07
CORBEL_SIZE, CORBEL_BOTTOM = (0.08, 0.03), WALL_TOP - 0.08
CORBEL_SITES = {
    "corbels_0": {"W": (-0.30, -0.10, 0.10, 0.30), "N": (-0.40, -0.20)},
    "corbels_1": {"E": (-0.30, -0.10, 0.10, 0.30), "N": (0.20, 0.40)},
}
PARENT = {
    "turbine": "roof_0", "vents": "roof_0", "stack_0": "roof_1", "stack_1": "roof_1", "guy_anchors": "roof_1", "door": "gate_frame",
}
ANCHOR_HOSTS = {
    "anchor_gate_dust": "gate_frame", "anchor_exhaust_0": "stack_0", "anchor_exhaust_1": "stack_1", "anchor_hum": "turbine",
    "smoke_hall": "walls", "smoke_break": "walls", "smoke_roof": "roof_1",
}
SUPPORTS = {
    "walls": ("plinth",), "wall_header": ("walls",), "gate_frame": ("plinth", "walls"), "roof_0": ("walls", "wall_header"),
    "roof_1": ("walls", "wall_header"), "turbine": ("roof_0",), "vents": ("roof_0",), "stack_0": ("roof_1",), "stack_1": ("roof_1",),
    "guy_anchors": ("roof_1",), "pipes": ("plinth",), "cabinets_0": ("plinth",), "cabinets_1": ("plinth",), "plinth": ("footing",),
    "corbels_0": ("walls",), "corbels_1": ("walls",), "transformer": ("plinth",),
    "rubble_stump": ("plinth",), "rubble_0": ("plinth",), "rubble_1": ("plinth",), "rubble_2": ("plinth",),
}
REQUIRED = {"corbels_0": ("walls", "roof_0"), "corbels_1": ("walls", "roof_1"), "turbine": ("roof_0",), "cabinets_0": ("walls", "plinth"), "cabinets_1": ("walls", "plinth")}
GUIDED = {"door": ("walls", "plinth")}

DELTAS = {
    100: {},
    60: {"gone": ("cabinets_1", "guy_anchors")},
    25: {
        "gone": ("roof_0", "turbine", "vents", "corbels_0"),
        "wall": {5: 0.46, 6: 0.42},
        "stack": {"stack_1": 0.80},
        "smoke": True,
    },
    0: {
        "gone": ("roof_1", "stack_0", "stack_1", "wall_header", "door", "cabinets_0", "pipes", "corbels_1", "transformer"),
        "wall": {0: 0.36, 1: 0.36, 2: 0.30, 3: 0.40, 4: 0.28, 5: 0.26, 6: 0.30, 7: 0.36, 8: 0.34},
        "frame_top": 0.34,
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


def stack_top(wear, name):
    return STATE[wear].get("stack", {}).get(name, STACK_TOP)


def regressions():
    return engine.regressions(STATE, ORDER) + [
        f"{a}->{b}: {name} rises" for a, b in zip(ORDER, ORDER[1:]) for name in STACK_SITES if stack_top(b, name) > stack_top(a, name)
    ]


def dead_entries():
    return engine.dead_entries(DELTAS, ORDER)


def present(wear):
    names = set(SUPPORTS) | set(GUIDED) | set(PARENT) | {"footing", "plinth", "walls"}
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


def jamb_problems():
    """Door jambs taller than the wall stub beside them at their outer edge (the jamb's wall side would be a hole)."""
    problems = []
    for wear in ORDER:
        top = STATE[wear].get("frame_top", WALL_TOP)
        for station in (1, 7):
            if wall_heights(wear)[station] < top - 1e-9:
                problems.append(f"{wear}: jamb {top} over the wall {wall_heights(wear)[station]} at station {station}")
    return problems


def stack_tiers(top):
    """(z0, z1, r0, r1, team) of every tier of a stack up to `top`; a broken stack ends in a flat cut of its last tier."""
    z, tiers = LID_TOP, []
    for height, r0, r1, team in STACK_PROFILE:
        if z + height > top + 1e-9:
            share = (top - z) / height
            return tiers + [(z, top, r0, r0 + (r1 - r0) * share, team)] if share > 1e-9 else tiers
        tiers.append((z, z + height, r0, r1, team))
        z += height
    return tiers


def profile_problems():
    """The tiers join ring to ring and add up to the full stack height."""
    problems = []
    tiers = stack_tiers(STACK_TOP)
    if abs(tiers[-1][1] - STACK_TOP) > 1e-9:
        problems.append(f"the stack profile ends at {tiers[-1][1]:.3f}, not {STACK_TOP}")
    problems += [f"stack tier {i + 1} starts at radius {b[2]} after {a[3]}" for i, (a, b) in enumerate(zip(tiers, tiers[1:])) if abs(a[3] - b[2]) > 1e-9]
    return problems


def stack_problems():
    """A stack stands on the east roof half: its base inside the flat, its broken top between the minimum and the full height."""
    problems = []
    flat_x, flat_y = (JOINT_X, KEEP[1] + EAVE - FLANK_RUN), (KEEP[2] + FLANK_RUN, KEEP[3] + EAVE - FLANK_RUN)
    for name, (x, y) in STACK_SITES.items():
        inside = flat_x[0] <= x - STACK_CAP_RADIUS and x + STACK_CAP_RADIUS <= flat_x[1] and flat_y[0] <= y - STACK_CAP_RADIUS and y + STACK_CAP_RADIUS <= flat_y[1]
        if not inside:
            problems.append(f"{name} at ({x}, {y}) is off the east roof flat")
        problems += [f"{wear}: {name} top {stack_top(wear, name)} under {LID_TOP + STACK_MIN_HEIGHT}" for wear in ORDER if not is_gone(wear, name) and stack_top(wear, name) < LID_TOP + STACK_MIN_HEIGHT]
    return problems + profile_problems()


def table_problems():
    found = regressions() + dead_entries() + orphans() + covered_wall_problems()
    return found + jamb_problems() + stack_problems()
