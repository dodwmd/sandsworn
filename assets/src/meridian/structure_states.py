"""Damage-state engine shared by structures (plain Python, no Blender imports, so checks run anywhere).

Each wear state is the previous one plus new damage: `deltas` lists only what is new and `running_states` merges them in
order. Hinge angles and shifts only grow, wall heights only fall, part names in `gone` stay gone.
"""

GROWING = ("hinge", "shift")
MOVER_KEYED = ("rests", "hinges_on")
FALLING = ("wall", "pilaster")
SHRINKING = ("frame_top", "stack_top")


def merged(base, extra):
    out = dict(base)
    for key, value in extra.items():
        old = out.get(key)
        if isinstance(value, dict) and isinstance(old, dict):
            out[key] = merged(old, value)
        elif key == "gone" and isinstance(old, tuple):
            out[key] = tuple(dict.fromkeys(old + value))
        else:
            out[key] = value
    return out


def pruned(state):
    """The state without hinge, shift, rests and hinges_on entries of parts that are gone."""
    gone = state.get("gone", ())
    out = dict(state)
    for key in GROWING + MOVER_KEYED:
        if key in out:
            out[key] = {name: value for name, value in out[key].items() if name not in gone}
    return out


def running_states(deltas, order):
    states, current = {}, {}
    for wear in order:
        current = merged(current, deltas[wear])
        states[wear] = pruned(current)
    return states


def grows(old, new):
    olds, news = (old, new) if isinstance(old, tuple) else ((old,), (new,))
    return all(abs(b) >= abs(a) and a * b >= 0 for a, b in zip(olds, news))


def falls(old, new):
    return new <= old


def regressions(states, order):
    """Messages for every value that shrinks, flips or reverts from one state to the next."""
    problems = []
    for earlier, later in zip(order, order[1:]):
        before, after = states[earlier], states[later]
        problems += [f"{earlier}->{later}: {name} comes back" for name in before.get("gone", ()) if name not in after.get("gone", ())]
        for keys, ok in ((GROWING, grows), (FALLING, falls)):
            for key in keys:
                problems += _violations(key, before.get(key, {}), after.get(key, {}), (earlier, later), ok)
        problems += [f"{earlier}->{later}: {key} rises" for key in SHRINKING if key in before and after.get(key, before[key]) > before[key]]
    return problems


def _violations(key, before, after, span, ok):
    return [
        f"{span[0]}->{span[1]}: {key} {name} {old} -> {after[name]} shrinks or flips"
        for name, old in before.items()
        if name in after and not ok(old, after[name])
    ]


def dead_entries(deltas, order):
    """Hinge or shift entries written for a part that is already gone in that state."""
    problems, gone = [], ()
    for wear in order:
        gone = gone + tuple(deltas[wear].get("gone", ()))
        problems += [f"{wear}: {key} entry for gone part {name}" for key in GROWING for name in deltas[wear].get(key, {}) if name in gone]
    return problems
