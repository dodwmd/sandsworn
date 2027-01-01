"""Ridge skiff damage states as data (no Blender imports, so the checks run in plain Python).

Chapter 11 section 5: damage is cumulative part loss in the order skin, stay, spar, frame, and nothing un-tears. Parts that
animate or bend are built at rest and carry their damage as a node transform: `NODE[part][wear]` is (degrees about X, Y, Z
taken in that order about the part's pivot, then a shift in tiles), and every later state keeps or grows each channel.
Parts whose geometry changes (a holed jib, a scorched stub) are rebuilt for that state only: `VARIANT`.
"""

ORDER = (100, 60, 25, 0)
NO_SHIFT = (0.0, 0.0, 0.0)

GONE = {
    100: (),
    60: (),
    25: ("jib", "stay"),
    0: ("jib", "mast", "stay"),
}
VARIANT = {
    100: {},
    60: {"jib": "holed", "stay": "slack"},
    25: {},
    0: {"sail": "stub", "float_L": "stub", "float_R": "stub", "mount": "frame", "runner_L": "bare", "runner_R": "bare"},
}
NODE = {
    "jib": {60: (-2.5, 0.0, 0.0, NO_SHIFT)},
    "sail": {25: (0.0, 0.0, 4.0, NO_SHIFT), 0: (0.0, 0.0, 9.0, NO_SHIFT)},
    "runner_R": {25: (0.0, 0.0, 0.0, (0.0, 0.05, 0.0)), 0: (0.0, 0.0, 0.0, (0.0, 0.05, 0.0))},
    "runner_L": {0: (4.0, 0.0, 0.0, NO_SHIFT)},
    "mount": {25: (-6.0, 0.0, 0.0, NO_SHIFT), 0: (-7.0, 0.0, 0.0, (0.0, 0.0, -0.04))},
}
TEAM_PARTS = ("sail", "float_L", "float_R")
PARENT = {
    "mast": "hull", "sail": "hull", "jib": "hull", "mount": "hull", "stay": "hull",
    "float_L": "hull", "float_R": "hull", "barrel": "mount",
}
ANCHOR_HOSTS = {
    "anchor_muzzle": "barrel", "anchor_dust_L": "runner_L", "anchor_dust_R": "runner_R", "smoke_hull": "hull",
}


def is_gone(wear, name):
    return name in GONE[wear]


def variant(wear, name):
    return VARIANT[wear].get(name)


def node_entry(name, wear):
    """The cumulative node transform of a part at a wear state: the latest entry at or before it."""
    table = NODE.get(name, {})
    latest = (0.0, 0.0, 0.0, NO_SHIFT)
    for state in ORDER:
        if state in table:
            latest = table[state]
        if state == wear:
            break
    return latest


def channels(entry):
    rx, ry, rz, shift = entry
    return (rx, ry, rz, *shift)


def regressions():
    """Messages for every channel that shrinks or flips, and every part that comes back, from one state to the next."""
    problems = []
    for earlier, later in zip(ORDER, ORDER[1:]):
        problems += [f"{earlier}->{later}: {n} comes back" for n in GONE[earlier] if n not in GONE[later]]
        for name in NODE:
            before, after = channels(node_entry(name, earlier)), channels(node_entry(name, later))
            if not all(abs(b) >= abs(a) and a * b >= 0 for a, b in zip(before, after)):
                problems.append(f"{earlier}->{later}: {name} {before} -> {after} shrinks or flips")
    return problems


def dead_entries():
    """Node entries written for a part that is already gone at that state."""
    return [f"{wear}: entry for gone part {name}" for name, table in NODE.items() for wear in table if name in GONE[wear]]
