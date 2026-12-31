"""Lifter damage states as data (no Blender imports, so checks can run in plain Python).

Each wear state is the previous one plus new damage: DELTAS lists only what is new and `STATE` is the running merge.
Angles are degrees and only grow; part names in `gone` stay gone.

Keys: gone (part names removed), hinge {part: degrees about that part's hinge}, bent {corner: {blade: degrees}},
missing {corner: blades}, lip_torn (corners whose TEAM lip ring is half burnt away), pipe_tilt / pipe_gone /
pipe_short (exhaust pipes L, R), side_roll / side_yaw {side: degrees}, sink,
smoke, no_downwash, ribs_broken.
"""

ORDER = (100, 60, 25, 0)

DELTAS = {
    100: {},
    60: {
        "gone": ("clad_BL",),
        "hinge": {"clad_FR": 7, "vent_BR": 11, "vent_FL": 8, "hook_FL": -10, "leg_BR": 9, "stern_plate": 11,
                  "elytron_aft": 14, "elytron_mid": 4},
        "bent": {"FR": {1: 38}},
        "missing": {"FL": (1,)},
        "pipe_tilt": {"R": 12},
    },
    25: {
        "gone": ("clad_FL", "clad_BR", "vent_FL", "hook_BL", "hook_FL", "deck_plate", "elytron_aft"),
        "hinge": {"clad_FR": 9, "vent_BR": 15, "vent_BL": 12, "vent_FR": 9, "hook_BR": 20,
                  "leg_BR": 20, "leg_FL": 9, "stern_plate": 40, "bridge": 4, "elytron_mid": 8},
        "bent": {"FR": {1: 55}, "BR": {0: -40}},
        "missing": {"BL": (0, 1, 2)},
        "lip_torn": ("BR",),
        "pipe_gone": ("R",),
        "pipe_short": ("L",),
        "side_roll": {-1: 6.0},
        "side_yaw": {-1: 2.0},
        "smoke": True,
    },
    0: {
        "gone": ("duct_BL", "rotor_BL", "vent_BL", "clad_FR", "vent_BR", "hook_FR", "hook_BR", "cradle_L", "cradle_R", "leg_FR", "leg_BL",
                 "stern_plate"),
        "hinge": {"vent_FR": 14, "leg_BR": 35, "leg_FL": 25, "bridge": 14, "elytron_mid": 14, "prow": 10},
        "bent": {"FR": {1: 70, 2: 55}, "BR": {0: -60, 1: 50}},
        "missing": {"BR": (2,)},
        "lip_torn": ("FL",),
        "pipe_tilt": {"L": 15},
        "side_roll": {-1: 7.0, 1: 3.0},
        "side_yaw": {-1: 2.0, 1: -1.0},
        "sink": 0.08,
        "no_downwash": True,
        "ribs_broken": True,
    },
}


def merged(base, extra):
    out = dict(base)
    for key, value in extra.items():
        old = out.get(key)
        if isinstance(value, dict) and isinstance(old, dict):
            out[key] = merged(old, value)
        elif isinstance(value, tuple) and isinstance(old, tuple):
            out[key] = old + tuple(v for v in value if v not in old)
        else:
            out[key] = value
    return out


def pruned(state):
    """Hinges of gone parts and bends of missing blades are dropped from the running state."""
    gone, missing = state.get("gone", ()), state.get("missing", {})
    out = dict(state)
    out["hinge"] = {part: deg for part, deg in state.get("hinge", {}).items() if part not in gone}
    out["bent"] = {corner: {b: deg for b, deg in blades.items() if b not in missing.get(corner, ())}
                   for corner, blades in state.get("bent", {}).items()}
    return out


def cumulative():
    states, running = {}, {}
    for wear in ORDER:
        running = merged(running, DELTAS[wear])
        states[wear] = pruned(running)
    return states


STATE = cumulative()


def flat(node, path=()):
    if isinstance(node, dict):
        for key, value in node.items():
            yield from flat(value, path + (key,))
    else:
        yield path, node


def regression(path, before, after):
    if isinstance(before, tuple):
        missing = [v for v in before if v not in after]
        return f"{path}: {missing} dropped" if missing else None
    if isinstance(before, bool):
        return f"{path}: cleared" if before and not after else None
    if before * after < 0 or abs(after) < abs(before):
        return f"{path}: {before} -> {after}"
    return None


def dead_entries():
    """Delta entries aimed at a part that is already gone or a blade that is already missing."""
    found, gone, missing = [], set(), {}
    for wear in ORDER:
        delta = DELTAS[wear]
        gone |= set(delta.get("gone", ()))
        for corner, blades in delta.get("missing", {}).items():
            missing[corner] = set(missing.get(corner, ())) | set(blades)
        found += [f"{wear}: hinge on gone part {part}" for part in delta.get("hinge", {}) if part in gone]
        found += [f"{wear}: bend on missing blade {corner}{b}" for corner, blades in delta.get("bent", {}).items()
                  for b in blades if b in missing.get(corner, ())]
    return found


def removed_with_owner(path, newer_state):
    if path[0] == "hinge":
        return path[1] in newer_state.get("gone", ())
    if path[0] == "bent":
        return path[2] in newer_state.get("missing", {}).get(path[1], ())
    return False


def regressions(states=None):
    """Damage that shrinks, reverses or disappears between consecutive wear states."""
    states = states or STATE
    found = []
    for older, newer in zip(ORDER, ORDER[1:]):
        later = dict(flat(states[newer]))
        for path, before in flat(states[older]):
            if path not in later:
                if not removed_with_owner(path, states[newer]):
                    found.append(f"{older}->{newer} {path}: removed")
                continue
            problem = regression(path, before, later[path])
            if problem:
                found.append(f"{older}->{newer} {problem}")
    return found


if __name__ == "__main__":
    problems = regressions() + dead_entries()
    print("\n".join(problems) or "STATES_MONOTONE")
    raise SystemExit(1 if problems else 0)
