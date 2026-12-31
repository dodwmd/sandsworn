"""Slab-works damage states as data (no Blender imports, so checks run in plain Python).

Each wear state is the previous one plus new damage. `DELTAS` lists only what is new and `STATE` is the running merge.
Angles are degrees about the part's hinge (HINGES in slab_works_geo) and only grow; shifts only grow per axis; wall
heights only fall; part names in `gone` stay gone.

Keys: gone (part names removed), hinge {part: degrees}, shift {part: (x, y, z)}, wall {station: top height},
buttress {name: top height}, frame_top (jamb height, head removed when set), stack_top (shaft height, cap removed when set),
smoke (hall smoke anchor), rubble (fallen pieces present).
"""

ORDER = (100, 60, 25, 0)
STATION_COUNT = 13
INTACT_WALL = 1.00
NODE_PARTS = ("gate_door", "gantry")
PARENT = {"gate_door": "gate_frame", "gantry": "gantry_rail", "vent_0": "roof_1", "vent_1": "roof_1"}
ANCHOR_HOSTS = {"anchor_gantry_hook": "gantry", "anchor_gate_dust": "gate_frame", "anchor_stack_dust": "stack", "smoke_hall": "walls"}

DELTAS = {
    100: {},
    60: {
        "hinge": {"roof_1": 3, "vent_1": 6, "gate_door": 1.5, "stack": 2, "band_N0": 1.5, "stockpile": 2},
        "shift": {"gate_door": (0.0, 0.0, 0.02), "gantry": (0.0, 0.05, 0.0)},
        "wall": {3: 0.97, 6: 0.95, 11: 0.98},
        "buttress": {"buttress_N1": 0.80},
    },
    25: {
        "gone": ("roof_0", "band_S2", "band_N1", "rib_0", "rib_1", "buttress_N1"),
        "hinge": {"roof_1": 12, "vent_1": 14, "vent_0": 5, "gate_door": 5, "stack": 8, "band_S0": 3, "band_W": 4, "band_N0": 3,
                  "gantry_rail": 5, "gate_frame": 2, "stockpile": 5},
        "shift": {"gate_door": (0.0, 0.0, 0.10), "gantry": (0.0, 0.15, 0.0)},
        "wall": {1: 0.62, 3: 0.86, 6: 0.46},
        "buttress": {"buttress_S1": 0.60},
        "smoke": True,
    },
    0: {
        "gone": ("roof_1", "roof_2", "vent_0", "vent_1", "gate_door", "gantry", "wall_header", "band_E", "band_N2",
                 "band_S1", "band_S0", "buttress_S1", "buttress_S0"),
        "hinge": {"band_W": 24, "band_N0": 32, "gantry_rail": 22, "stack": 14, "stockpile": 9, "gate_frame": 4},
        "shift": {"band_W": (-0.06, 0.0, -0.44), "band_N0": (0.0, 0.10, -0.62),
                  "stack": (0.10, 0.0, -0.60)},
        "wall": {0: 0.52, 1: 0.40, 2: 0.58, 3: 0.46, 4: 0.66, 5: 0.44, 6: 0.34, 7: 0.50, 8: 0.62, 9: 0.42, 10: 0.55, 11: 0.38,
                 12: 0.48},
        "buttress": {"buttress_N0": 0.45},
        "frame_top": 0.62,
        "stack_top": 1.40,
        "rubble": True,
    },
}


def merged(base, extra):
    out = dict(base)
    for key, value in extra.items():
        old = out.get(key)
        if isinstance(value, dict) and isinstance(old, dict):
            out[key] = merged(old, value)
        elif isinstance(value, tuple) and isinstance(old, tuple):
            out[key] = tuple(dict.fromkeys(old + value))
        else:
            out[key] = value
    return out


def pruned(state):
    gone = state.get("gone", ())
    out = dict(state)
    for key in ("hinge", "shift", "buttress"):
        if key in out:
            out[key] = {name: value for name, value in out[key].items() if name not in gone}
    return out


def running_states():
    states, current = {}, {}
    for wear in ORDER:
        current = merged(current, DELTAS[wear])
        states[wear] = pruned(current)
    return states


STATE = running_states()


def wall_heights(wear):
    given = STATE[wear].get("wall", {})
    return [given.get(i, INTACT_WALL) for i in range(STATION_COUNT)]


def is_gone(wear, name):
    return name in STATE[wear].get("gone", ())


def regressions():
    """Messages for every value that shrinks, flips or reverts from one state to the next."""
    problems = []
    for earlier, later in zip(ORDER, ORDER[1:]):
        problems += _check_pair(STATE[earlier], STATE[later], earlier, later)
        problems += [f"{earlier}->{later}: wall {i} rises" for i, (a, b) in enumerate(zip(wall_heights(earlier), wall_heights(later))) if b > a]
    return problems


def _check_pair(before, after, earlier, later):
    problems = [f"{earlier}->{later}: {n} comes back" for n in before.get("gone", ()) if n not in after.get("gone", ())]
    for key in ("hinge", "shift", "buttress"):
        for name, old in before.get(key, {}).items():
            new = after.get(key, {}).get(name, old)
            if not _grows(key, old, new):
                problems.append(f"{earlier}->{later}: {key} {name} {old} -> {new} shrinks or flips")
    for key in ("frame_top", "stack_top"):
        if key in before and after.get(key, before[key]) > before[key]:
            problems.append(f"{earlier}->{later}: {key} rises")
    return problems


def dead_entries():
    """Hinge or shift entries written for a part that is already gone in that state."""
    problems, gone = [], ()
    for wear in ORDER:
        gone = gone + tuple(DELTAS[wear].get("gone", ()))
        problems += [f"{wear}: {key} entry for gone part {name}" for key in ("hinge", "shift") for name in DELTAS[wear].get(key, {}) if name in gone]
    return problems


def _grows(key, old, new):
    if key == "buttress":
        return new <= old
    olds, news = (old, new) if isinstance(old, tuple) else ((old,), (new,))
    return all(abs(b) >= abs(a) and a * b >= 0 for a, b in zip(olds, news))
