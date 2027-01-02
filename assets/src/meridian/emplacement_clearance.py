"""Bake-cage clearance of the emplacement low poly in every wear state (the rule is structure_clearance's).

blender -b --factory-startup --python-exit-code 1 --python emplacement_clearance.py [-- verbose | selftest]
No finding is designed: the turret and the barrel are checked in their damaged pose and nothing is exempt. `selftest` plants a box
lying on the roof at the hatch site, twice: named `planted` and named after the replaced part `hatch` (the plant takes the replaced
part's index, so no other part's faces shift). It expects both to be reported (PLANTED_CAUGHT) and the unplanted emplacement to be clean.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import emplacement_geo
import emplacement_states as layout
import structure_clearance as clearance
from harvester_geo import IRON, box_pts
from structure_kit import StructPart

PLANTED_WEAR = 100
PLANTED_NAMES = ("planted", "hatch")
PLANTED_HALF, PLANTED_HEIGHT = 0.04, 0.05


def planted_box(name, pivot, index):
    planted = StructPart(name, False, pivot=pivot)
    x, y = layout.HATCH_AT
    planted.box(box_pts(x - PLANTED_HALF, x + PLANTED_HALF, y - PLANTED_HALF, y + PLANTED_HALF, layout.ROOF_TOP, layout.ROOF_TOP + PLANTED_HEIGHT), IRON, drop=(), ch=0.0)
    planted.finish(index)
    return planted


def planted_parts(name):
    """The emplacement with a box named `name` added; a box named after a part replaces it at the same index."""
    parts, _ = emplacement_geo.build(False, PLANTED_WEAR)
    names = [part.name for part in parts]
    if name not in names:
        return parts + [planted_box(name, (0.0, 0.0, 0.0), len(parts))]
    index = names.index(name)
    return parts[:index] + [planted_box(name, parts[index].pivot, index)] + parts[index + 1:]


def planted_findings(name):
    return [key for key in clearance.part_findings(planted_parts(name), PLANTED_WEAR) if name in key]


def selftest():
    caught = {name: planted_findings(name) for name in PLANTED_NAMES}
    clean = clearance.report(emplacement_geo) == 0
    ok = all(caught.values()) and clean
    print("PLANTED_CAUGHT" if ok else f"SELFTEST_FAILED caught={caught} clean={clean}")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    selftest() if "selftest" in sys.argv else clearance.main(emplacement_geo)
