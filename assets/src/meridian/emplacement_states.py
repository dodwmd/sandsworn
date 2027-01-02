"""Emplacement layout constants, supports and damage states as data (no Blender imports, so checks run in plain Python).

Each wear state is the previous one plus new damage (structure_states). Keys: gone (part names removed), hinge {part: degrees}
node turn, wall {part: top height}, smoke (smoke anchors present), rubble (fallen pieces present). The casemate is a solid mass on a
two-step plinth; a flat roof slab sits on it and carries the turret collar, the roof hatch and a vent. The turret is one node that
turns about the collar axis (hinge about Z) and carries the barrel node, which tilts about the trunnion (hinge about X) and recoils
along its own axis. SUPPORTS declares what every part stands on in every state (the checks measure it on the GLBs) and a part whose
support is gone must be gone too (`orphans`). The barrel is guided: it runs in the gun port of the turret (`emplacement_travel.gun_problems`).
"""

import structure_states as engine

ORDER = (100, 60, 25, 0)
HALF = 0.5
HALL = (-0.28, 0.28, -0.28, 0.28)
PLINTH_OUTSETS = (0.10, 0.05)
FLOOR = 0.30
CASEMATE_BASE, CASEMATE_TOP_HALF, CASEMATE_TOP = 0.28, 0.25, 0.68
STUMP_TOP = 0.50
ROOF_BOTTOM, ROOF_TOP_HALF, ROOF_BOTTOM_Z, ROOF_TOP = 0.36, 0.33, CASEMATE_TOP, 0.78
COLLAR_R0, COLLAR_R1, COLLAR_TOP = 0.30, 0.27, 0.84
COLLAR_SEGMENTS = 16
TURRET_HALF_X, TURRET_BACK, TURRET_FRONT, TURRET_TOP = 0.22, -0.13, 0.13, 1.12
TURRET_REAR_TOP = -0.10
PORT_HALF_X, PORT_Z, PORT_DEPTH, PORT_WALL = 0.08, (0.89, 1.06), 0.13, 0.004
SIGHT_TOP = 1.27
TURRET_PIVOT = (0.0, 0.0, COLLAR_TOP)
BARREL_AXIS_Z = 0.975
BARREL_PIVOT = (0.0, 0.07, BARREL_AXIS_Z)
BARREL_REAR, BARREL_MUZZLE = 0.095, 0.47
BARREL_RADII = (0.032, 0.040, 0.052)
RECOIL = 0.08
ELEVATION = (-8.0, 16.0)
HATCH_AT, VENT_AT = (0.27, -0.27), (-0.27, -0.27)
HATCH_TOP, VENT_TOP = 0.82, 0.84
LADDER_X, LADDER_Y, LADDER_TOP = (0.385, 0.415), (-0.23, -0.11), 0.84
AXES = {"turret": (0.0, 0.0, 1.0), "barrel": (1.0, 0.0, 0.0)}
NODE_PARTS = ("turret", "barrel")
PARENT = {"barrel": "turret"}
ANCHOR_HOSTS = {"anchor_muzzle": "barrel", "smoke_turret": "turret", "smoke_casemate": "casemate"}
SUPPORTS = {
    "plinth": ("footing",), "casemate": ("plinth",), "roof": ("casemate",), "collar": ("roof",), "turret": ("collar",),
    "hatch": ("roof",), "vent": ("roof",), "ladder": ("casemate", "footing"), "corbels": ("casemate", "roof"),
    "rubble_cap": ("casemate",), "rubble_shield": ("casemate",),
}
GUIDED = {"barrel": ("turret",)}
RUBBLE_PARTS = ("rubble_cap", "rubble_shield")
DELTAS = {
    100: {},
    60: {"gone": ("ladder",), "hinge": {"turret": 4.0}},
    25: {"gone": ("hatch", "vent"), "hinge": {"turret": 9.0, "barrel": -6.0}, "smoke": True},
    0: {"gone": ("roof", "collar", "turret", "barrel", "corbels"), "wall": {"casemate": STUMP_TOP}, "rubble": True},
}
STATE = engine.running_states(DELTAS, ORDER)


def is_gone(wear, name):
    return name in STATE[wear].get("gone", ())


def casemate_top(wear):
    return STATE[wear].get("wall", {}).get("casemate", CASEMATE_TOP)


def own_hinge(wear, name):
    return STATE[wear].get("hinge", {}).get(name, 0.0)


def regressions():
    return engine.regressions(STATE, ORDER)


def dead_entries():
    return engine.dead_entries(DELTAS, ORDER)


def present(wear):
    names = set(SUPPORTS) | set(GUIDED) | set(PARENT) | {"footing", "plinth", "casemate"}
    return {name for name in names if not is_gone(wear, name) and (wear == 0 or name not in RUBBLE_PARTS)}


def orphans():
    """Parts that stand on, ride on or are guided by a part that is gone in that state while they are not."""
    problems = []
    for wear in ORDER:
        held = {**SUPPORTS, **GUIDED, **{child: (parent,) for child, parent in PARENT.items()}}
        for name in present(wear):
            problems += [f"{wear}: {name} rests on gone {base}" for base in held.get(name, ()) if is_gone(wear, base)]
    return problems


def table_problems():
    return regressions() + dead_entries() + orphans()
