"""Refinery layout constants and damage states as data (no Blender imports, so checks run in plain Python).

Plan (+X east, +Y north, tiles, z 0 at the slab underside). A raised plinth carries the process line on the west side: the silo at
the west end, the intake tower at the east end, a conveyor gallery between them over an open plaza with two process tanks, a long
shed on the north strip, a shorter one on the south strip and an open ingot bay in the south-west. East of the plinth the deck is
the dock apron: the harvester pulls in over the footing curb and parks under the intake gantry (two posts on the deck), whose head
(hood, cross beam and two sleeves round the posts) is the one animated node and lowers 0.15 tile to the harvester.

Every mass is a closed solid standing on its support, and every part has one declared support (`SUPPORTS`): the seating check
(refinery_seating) fails in any state when a part's lowest ring is not on its support. A roof sits exactly on the top rectangle of its
body; both contact faces are dropped while both are settled (structure_pose.resting) and the body keeps its top face as soon as
the roof is gone. No part is ever lifted or shifted except the gantry head, a node move along Z.

Each wear state is the previous one plus new damage (structure_states). Keys: gone (part names removed), shift {part: (x, y, z)},
top {mass: centre height of the broken top}, tilt {mass: (slope x, slope y) of the broken top plane}, stack_top (shaft height, cap
removed), smoke (smoke anchors present), rubble (fallen pieces present).
"""

import structure_states as engine

ORDER = (100, 60, 25, 0)
FOOTPRINT = (-1.5, 1.5, -1.0, 1.0)
CORE = (-1.24, 0.50, -0.74, 0.74)
STEP_OUTSET = 0.07
DECK, STEP_RISE, FLOOR = 0.10, 0.05, 0.20
ROOF_FASCIA, ROOF_RISE, ROOF_RUN = 0.10, 0.06, 0.07

MASSES = {
    "shed_n": (-1.20, 0.44, 0.42, 0.74),
    "shed_s": (-0.24, 0.44, -0.74, -0.36),
    "tower": (0.06, 0.44, -0.24, 0.24),
}
ROOF_OF = {"shed_n": "roof_n", "shed_s": "roof_s", "tower": "tower_roof", "silo": "silo_cap"}
BODY_TOPS = {"shed_n": 0.70, "shed_s": 0.56, "tower": 0.98, "silo": 1.10, "bay_walls": 0.54}

SILO_CENTRE, SILO_RADIUS, SILO_SEGS = (-0.87, 0.0), 0.34, 12
CAP_TOP, CAP_RADIUS_TOP, VENT_TOP = 1.32, 0.17, 1.39
TANK_SITES = {"tank_0": (-0.34, 0.15), "tank_1": (-0.34, -0.15)}
TANK_RADIUS, TANK_TOP, TANK_DOME, TANK_SEGS = 0.085, 0.50, 0.58, 8

BAY = {"west": (-1.20, -1.08, -0.74, -0.46), "north": (-1.20, -0.32, -0.46, -0.38), "east": (-0.44, -0.32, -0.74, -0.46)}
INGOT_SITES = {"ingot_0": (-0.97, -0.61), "ingot_1": (-0.76, -0.61), "ingot_2": (-0.55, -0.61)}
INGOT_HEIGHTS = {"ingot_0": (0.20, 0.10), "ingot_1": (0.14, 0.10), "ingot_2": (0.18, 0.08)}
VENT_SITES = {"vent_0": (0.12, 0.58), "vent_1": (0.28, 0.58)}
MONITOR = (-0.92, -0.02, 0.52, 0.62, 0.12)
STACK_CENTRE, STACK_SIZE, STACK_TOP = (0.24, -0.55), 0.18, 1.16

GALLERY_X, GALLERY_HALF = (-0.60, 0.12), 0.08
GALLERY_BOTTOM = (0.94, 0.70)
GALLERY_DEPTH = 0.12
POST_SITES = (-0.10, -0.38)
POST_HALF = 0.035

LEG_X, LEG_Y, LEG_HALF, LEG_TOP = 1.16, 0.66, 0.06, 1.36
SLEEVE_HALF, SLEEVE_Z = 0.11, (1.10, 1.30)
BEAM_HALF_X, BEAM_Z = 0.07, (1.16, 1.28)
HOOD_BOTTOM, HOOD_TOP = (1.05, 1.27, -0.28, 0.28), (1.00, 1.32, -0.34, 0.34)
HOOD_Z = (1.10, 1.20)
GANTRY_TRAVEL = 0.15
GRATE = (0.44, 0.485, -0.17, 0.17, 0.36, 0.60)

RUBBLE = (
    ("rubble_cap", (-0.28, 0.08), (0.44, 0.34, 0.11), 16.0, "team"),
    ("rubble_0", (-0.12, -0.25), (0.22, 0.12, 0.08), 24.0, "slab"),
    ("rubble_1", (-0.76, -0.62), (0.24, 0.14, 0.08), 20.0, "slab"),
)
SLAB_RUBBLE = tuple(name for name, *_ in RUBBLE)

NODE_PARTS = ("gantry_head",)
PARENT = {"gantry_head": "gantry_legs"}
ANCHOR_HOSTS = {
    "anchor_unload_dust": "gantry_head", "anchor_dock": "footing", "anchor_ingot_slot": "ingot_1", "anchor_stack_dust": "stack",
    "smoke_shed": "shed_n", "smoke_silo": "silo", "smoke_tower": "tower",
}
GROUND = {"footing": 0.0, "plinth": DECK, "gantry_legs": DECK}
SUPPORTS = {
    "plinth": "@", "gantry_legs": "@", "silo": "plinth", "silo_cap": "silo", "tower": "plinth", "tower_roof": "tower",
    "shed_n": "plinth", "roof_n": "shed_n", "monitor": "roof_n", "vent_0": "roof_n", "vent_1": "roof_n",
    "shed_s": "plinth", "roof_s": "shed_s", "stack": "roof_s", "bay_walls": "plinth", "tank_0": "plinth", "tank_1": "plinth",
    "ingot_0": "plinth", "ingot_1": "plinth", "ingot_2": "plinth", "gallery_posts": "plinth",
    **{name: "plinth" for name in SLAB_RUBBLE},
}
SIDE_MOUNTED = {"intake_grate": "tower"}
CARRIED = {"gallery": ("tower", "silo", "gallery_posts")}
ROOF_BODIES = tuple(ROOF_OF.values())

DELTAS = {
    100: {},
    60: {
        "gone": ("vent_1", "ingot_2"),
        "shift": {"gantry_head": (0.0, 0.0, -0.03)},
    },
    25: {
        "gone": ("roof_n", "monitor", "vent_0", "tower_roof", "gallery", "gallery_posts", "tank_0", "tank_1"),
        "shift": {"gantry_head": (0.0, 0.0, -0.10)},
        "top": {"shed_n": 0.46, "tower": 0.80},
        "tilt": {"shed_n": (0.10, -0.12), "tower": (-0.40, 0.20)},
        "stack_top": 1.02,
        "smoke": True,
        "rubble": ("rubble_0",),
    },
    0: {
        "gone": ("roof_s", "silo_cap", "stack", "intake_grate", "gantry_legs", "gantry_head", "ingot_0", "ingot_1"),
        "top": {"shed_n": 0.42, "shed_s": 0.34, "tower": 0.46, "silo": 0.66, "bay_walls": 0.30},
        "tilt": {"shed_n": (0.12, -0.14), "shed_s": (-0.12, 0.10), "tower": (-0.60, 0.30), "silo": (0.30, 0.12)},
        "rubble": SLAB_RUBBLE,
    },
}
STATE = engine.running_states(DELTAS, ORDER)


def is_gone(wear, name):
    return name in STATE[wear].get("gone", ())


def top_of(wear, name):
    return STATE[wear].get("top", {}).get(name, BODY_TOPS[name])


def tilt_of(wear, name):
    return STATE[wear].get("tilt", {}).get(name, (0.0, 0.0))


def centre_of(name):
    if name == "silo":
        return SILO_CENTRE
    if name == "bay_walls":
        return (-0.76, -0.54)
    x0, x1, y0, y1 = MASSES[name]
    return ((x0 + x1) / 2, (y0 + y1) / 2)


def top_at(wear, name, x, y):
    """Height of a mass top at (x, y): the intact top, or the broken plane of the state."""
    cx, cy = centre_of(name)
    sx, sy = tilt_of(wear, name)
    return top_of(wear, name) + sx * (x - cx) + sy * (y - cy)


def mass_pts(wear, name):
    """Eight corners of a body mass: bottom rectangle on the floor, top corners on the top plane of the state."""
    x0, x1, y0, y1 = MASSES[name]
    corners = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    return [(x, y, FLOOR) for x, y in corners] + [(x, y, top_at(wear, name, x, y)) for x, y in corners]


def shift_along(wear, name, axis):
    total = 0.0
    while name is not None:
        total += STATE[wear].get("shift", {}).get(name, (0.0, 0.0, 0.0))[axis]
        name = PARENT.get(name)
    return total


def regressions():
    """Messages for every value that shrinks, rises or reverts from one state to the next."""
    problems = engine.regressions(STATE, ORDER)
    for earlier, later in zip(ORDER, ORDER[1:]):
        before, after = STATE[earlier], STATE[later]
        problems += [f"{earlier}->{later}: {name} rubble comes back out" for name in before.get("rubble", ()) if name not in after.get("rubble", ())]
        for name, height in before.get("top", {}).items():
            if name in after.get("top", {}) and after["top"][name] > height:
                problems.append(f"{earlier}->{later}: top {name} rises {height} -> {after['top'][name]}")
        for name, slope in before.get("tilt", {}).items():
            if name in after.get("tilt", {}) and not engine.grows(slope, after["tilt"][name]):
                problems.append(f"{earlier}->{later}: tilt {name} {slope} -> {after['tilt'][name]} shrinks or flips")
    return problems


def dead_entries():
    return engine.dead_entries(DELTAS, ORDER)


def orphans():
    """Parts standing on a part that is gone, carried by a gone part, or mounted on a gone mass, while still present themselves."""
    problems = []
    for wear in ORDER:
        for name, support in SUPPORTS.items():
            if support != "@" and is_gone(wear, support) and not is_gone(wear, name):
                problems.append(f"{wear}: {name} stands on gone {support}")
        for name, host in SIDE_MOUNTED.items():
            if is_gone(wear, host) and not is_gone(wear, name):
                problems.append(f"{wear}: {name} is mounted on gone {host}")
        problems += [f"{wear}: {child} rides gone {parent}" for child, parent in PARENT.items() if is_gone(wear, parent) and not is_gone(wear, child)]
    return problems


def roof_support_problems():
    """A roof is never shifted and sits on a body that is still at its intact top: the only way a roof stays on a broken body is no roof."""
    problems = []
    for wear in ORDER:
        for mass, roof in ROOF_OF.items():
            if is_gone(wear, roof):
                continue
            if top_of(wear, mass) != BODY_TOPS[mass] or tilt_of(wear, mass) != (0.0, 0.0):
                problems.append(f"{wear}: {roof} sits on {mass}, whose top is broken")
            if roof in STATE[wear].get("shift", {}):
                problems.append(f"{wear}: {roof} is shifted, a roof is settled or gone")
    return problems


def unsupported_parts(names):
    """Part names with no declared support, side mount or carrier."""
    known = set(SUPPORTS) | set(SIDE_MOUNTED) | set(CARRIED) | set(NODE_PARTS) | {"footing"}
    return sorted(name for name in names if name not in known)


def broken_tops():
    """Broken top planes that dip under the floor anywhere on the mass."""
    problems = []
    for wear in ORDER:
        for name in MASSES:
            low = min(z for _, _, z in mass_pts(wear, name)[4:])
            if low < FLOOR + 0.05:
                problems.append(f"{wear}: {name} top falls to {low:.3f}, under the floor course")
    return problems
