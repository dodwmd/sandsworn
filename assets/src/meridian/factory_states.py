"""Factory layout constants and damage states as data (no Blender imports, so checks run in plain Python).

Each wear state is the previous one plus new damage (structure_states). Keys: gone (part names removed), hinge {part: degrees}
about the part's own pivot, shift {part: (x, y, z)}, wall {station: top height}, pilaster {name: top height}, frame_top
(jamb height, head removed when set), stack_top (shaft height, cap removed when set), smoke (smoke anchors present),
rubble (fallen pieces present). The wall chain runs counter-clockwise from the east edge of the gate bay (station 0) to its
west edge (station 9); every strip stands under exactly one roof section (LID_OF_STRIP).
"""

import structure_states as engine

ORDER = (100, 60, 25, 0)
HALL = (-1.10, 1.10, -0.44, 0.64)
WALL_THICKNESS = 0.14
GATE = (-0.62, 0.62)
FLOOR, GATE_TOP, WALL_TOP = 0.30, 0.74, 1.06
FLANK_RUN, FLANK_RISE = 0.14, 0.10
LID_TOP = WALL_TOP + FLANK_RISE
STATIONS = (
    (0.62, -0.44), (1.10, -0.44), (1.10, 0.64), (0.70, 0.64), (0.62, 0.64),
    (-0.62, 0.64), (-0.70, 0.64), (-1.10, 0.64), (-1.10, -0.44), (-0.62, -0.44),
)
LID_OF_STRIP = (2, 2, 2, 2, 1, 0, 0, 0, 0)
PILASTER_STRIP = {
    "pilaster_S1": 0, "pilaster_E": 1, "pilaster_N2": 2, "pilaster_N1": 4, "pilaster_N0": 6, "pilaster_W": 7, "pilaster_S0": 8,
}
PILASTER_TOP = 0.92
NODE_PARTS = ("gate_door", "crane")
PARENT = {
    "gate_door": "gate_frame", "crane": "runway", "runway": "crane_frame", "crane_frame": "roof_1", "vent_0": "roof_0", "vent_1": "roof_0",
    "stack": "roof_2",
}
ANCHOR_HOSTS = {
    "anchor_crane_hook": "crane", "anchor_gate_dust": "gate_frame", "anchor_spawn": "gate_frame", "anchor_stack_dust": "stack",
    "smoke_hall": "walls", "smoke_break": "walls", "smoke_roof": "roof_1",
}

DELTAS = {
    100: {},
    60: {
        "gone": ("vent_1",),
        "shift": {"gate_door": (0.0, 0.0, 0.02), "crane": (0.05, 0.0, 0.0), "roof_0": (-0.05, 0.0, 0.05)},
        "pilaster": {"pilaster_N0": 0.74},
    },
    25: {
        "gone": ("roof_0", "vent_0", "pilaster_N0", "pilaster_S0"),
        "hinge": {"roof_2": 6},
        "shift": {"gate_door": (0.0, 0.0, 0.10), "crane": (0.15, 0.0, 0.0), "roof_2": (0.05, 0.0, 0.0)},
        "wall": {0: 1.00, 1: 1.00, 2: 1.00, 3: 1.00, 6: 0.82, 7: 0.62, 8: 0.70, 9: 0.96},
        "pilaster": {"pilaster_W": 0.54},
        "stack_top": 1.36,
        "smoke": True,
    },
    0: {
        "gone": ("roof_1", "roof_2", "crane_frame", "runway", "crane", "wall_header", "gate_door", "stack", "pilaster_N1", "pilaster_N2",
                 "pilaster_E", "pilaster_S1", "pilaster_W"),
        "wall": {0: 0.52, 1: 0.40, 2: 0.58, 3: 0.46, 4: 0.66, 5: 0.44, 6: 0.34, 7: 0.50, 8: 0.62, 9: 0.42},
        "frame_top": 0.40,
        "rubble": True,
    },
}
STATE = engine.running_states(DELTAS, ORDER)


def wall_heights(wear):
    given = STATE[wear].get("wall", {})
    return [given.get(i, WALL_TOP) for i in range(len(STATIONS))]


def pilaster_top(wear, name):
    return STATE[wear].get("pilaster", {}).get(name, PILASTER_TOP)


def is_gone(wear, name):
    return name in STATE[wear].get("gone", ())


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
    width, problems = 0.12, []
    for wear in ORDER:
        heights = wall_heights(wear)
        top = STATE[wear].get("frame_top", GATE_TOP + width)
        for x, (a, b), (xa, xb) in ((GATE[0] - width, (8, 9), (HALL[0], GATE[0])), (GATE[1] + width, (1, 0), (HALL[1], GATE[1]))):
            wall = heights[a] + (heights[b] - heights[a]) * (x - xa) / (xb - xa)
            if wall < top - 1e-9:
                problems.append(f"{wear}: jamb at x {x} is {top}, the wall beside it {wall:.3f}")
    return problems


def buried_pilasters():
    """Pilasters taller than the wall strip they stand against (their wall face would be a hole)."""
    heights = {wear: wall_heights(wear) for wear in ORDER}
    return [
        f"{wear}: {name} top {pilaster_top(wear, name)} over wall {min(heights[wear][strip:strip + 2])}"
        for wear in ORDER for name, strip in PILASTER_STRIP.items()
        if not is_gone(wear, name) and pilaster_top(wear, name) > min(heights[wear][strip:strip + 2])
    ]
