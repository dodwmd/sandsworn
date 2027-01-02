"""Bake-cage clearance of the barracks low poly in every wear state (the rule is structure_clearance's).

blender -b --factory-startup --python-exit-code 1 --python barracks_clearance.py [-- verbose | selftest]
No finding is designed: no part ever moves except the node-animated door leaves, so nothing is exempt. `selftest` plants a box
lying on the settled east roof half, twice: named `planted` and named after the replaced part `roof_1` (the plant takes the
replaced part's index, so no other part's faces shift). It expects both to be reported (PLANTED_CAUGHT) and the unplanted
barracks to be clean.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import barracks_geo
import barracks_states as layout
import structure_clearance as clearance
from harvester_geo import IRON, box_pts
from structure_kit import StructPart

PLANTED_WEAR = 100
PLANTED_AT = (0.30, 0.45)
PLANTED_NAMES = ("planted", "roof_1")


def planted_box(name, pivot, index):
    planted = StructPart(name, False, pivot=pivot)
    x, y = PLANTED_AT
    planted.box(box_pts(x - 0.05, x + 0.05, y - 0.05, y + 0.05, layout.LID_TOP, layout.LID_TOP + 0.05), IRON, drop=(), ch=0.0)
    planted.finish(index)
    return planted


def planted_parts(name):
    """The barracks with a box named `name` added; a box named after a part replaces it at the same index."""
    parts, _ = barracks_geo.build(False, PLANTED_WEAR)
    names = [part.name for part in parts]
    if name not in names:
        return parts + [planted_box(name, (0.0, 0.0, 0.0), len(parts))]
    index = names.index(name)
    return parts[:index] + [planted_box(name, parts[index].pivot, index)] + parts[index + 1:]


def planted_findings(name):
    return [key for key in clearance.part_findings(planted_parts(name), PLANTED_WEAR) if name in key]


def selftest():
    caught = {name: planted_findings(name) for name in PLANTED_NAMES}
    clean = clearance.report(barracks_geo) == 0
    ok = all(caught.values()) and clean
    print("PLANTED_CAUGHT" if ok else f"SELFTEST_FAILED caught={caught} clean={clean}")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    selftest() if "selftest" in sys.argv else clearance.main(barracks_geo)
