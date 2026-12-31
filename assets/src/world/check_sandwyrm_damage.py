"""Check the cumulative damage tables of the sandwyrm: from one wear state to the next no rotation, shift or tip cut
shrinks or flips, no state is skipped once a part is damaged, and a lost part stays lost.

blender -b --factory-startup --python-exit-code 1 --python check_sandwyrm_damage.py
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import sandwyrm_geo as geo

ORDER = (100, 60, 25, 0)
IDLE = (0, 0, 0, geo.NO_SHIFT)


def channels(entry):
    rx, ry, rz, shift = entry
    return (rx, ry, rz, *shift)


def check_series(label, series):
    for earlier, later in zip(series, series[1:]):
        for a, b in zip(earlier, later):
            assert abs(b) >= abs(a) and a * b >= 0, f"{label}: {earlier} -> {later} shrinks or flips"


def lost_from(name):
    if name.startswith("plate_"):
        index = int(name.removeprefix("plate_"))
        return next((w for w in ORDER if index in geo.GONE_PLATES[w]), None)
    return None


def check_states(label, name, states, idle):
    lost = lost_from(name)
    alive = ORDER if lost is None else ORDER[: ORDER.index(lost)]
    assert not set(states) - set(alive), f"{label}: damage entries after the part is lost"
    used = [wear for wear in alive if wear in states]
    if used:
        assert used == list(alive[len(alive) - len(used):]), f"{label}: a damaged part skips a state {sorted(states)}"
    check_series(label, [states.get(wear, idle) for wear in alive])


def check_damage_tables():
    for name, (_, states) in geo.DAMAGE.items():
        check_states(name, name, {wear: channels(entry) for wear, entry in states.items()}, channels(IDLE))
    for name, (_, depths) in geo.CHIPS.items():
        check_states(f"{name} chip", name, {wear: (depth,) for wear, depth in depths.items()}, (0.0,))


def check_losses():
    for earlier, later in zip(ORDER, ORDER[1:]):
        assert set(geo.GONE_PLATES[earlier]) <= set(geo.GONE_PLATES[later]), f"plates come back at {later}"
    for name, cuts in geo.MANDIBLE_CUT.items():
        lost = lost_from(name)
        alive = ORDER if lost is None else ORDER[: ORDER.index(lost)]
        check_series(f"{name} tip cut", [(float(cuts[wear]),) for wear in alive])


def check_built_parts():
    seen = {wear: {part.name for part in geo.build(False, wear)[0]} for wear in ORDER}
    for name in sorted(set().union(*seen.values())):
        if name.startswith("plate_"):
            present = [name in seen[wear] for wear in ORDER]
            assert present == sorted(present, reverse=True), f"{name} comes back: {present}"
    for wear in ORDER:
        names = seen[wear]
        for index in geo.GONE_PLATES[wear]:
            assert geo.plate_name(index) not in names and f"wound_{index:02d}" in names, f"plate {index} at wear {wear}"


def main():
    check_damage_tables()
    check_losses()
    check_built_parts()
    print("DAMAGE_TABLE_MONOTONE")


main()
