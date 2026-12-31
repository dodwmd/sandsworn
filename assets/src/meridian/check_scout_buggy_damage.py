"""Check the cumulative DAMAGE table of the scout buggy: from one wear state to the next no rotation or shift shrinks (a part that is dropped ends its series).

blender -b --factory-startup --python check_scout_buggy_damage.py
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scout_buggy_geo as geo

ORDER = (100, 60, 25, 0)


def channels(entry):
    rx, ry, rz, shift = entry
    return (rx, ry, rz, *shift)


def check_series(label, series):
    for earlier, later in zip(series, series[1:]):
        for a, b in zip(earlier, later):
            assert abs(b) >= abs(a) and a * b >= 0, f"{label}: {earlier} -> {later} shrinks or flips"


def main():
    for name, (_, states) in geo.DAMAGE.items():
        last = max(ORDER.index(wear) for wear in states)
        series = [channels(states.get(wear, (0, 0, 0, geo.NO_SHIFT))) for wear in ORDER[: last + 1]]
        check_series(name, series)
    for tag, by_wear in geo.FLAT_WHEELS.items():
        check_series(f"wheel {tag}", [(1.0 - by_wear.get(wear, 1.0),) for wear in ORDER])
    for earlier, later in zip(ORDER, ORDER[1:]):
        assert geo.GONE_WHEELS[earlier] <= geo.GONE_WHEELS[later] and geo.GONE_FENDERS[earlier] <= geo.GONE_FENDERS[later]
    tilt = [geo.GROUP_TILT.get(wear, (0.0, 0.0)) for wear in ORDER]
    check_series("tilt", tilt)
    print("DAMAGE_TABLE_MONOTONE")


main()
