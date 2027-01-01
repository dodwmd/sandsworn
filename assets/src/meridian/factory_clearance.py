"""Bake-cage clearance of the factory low poly in every wear state (the rule is structure_clearance's).

blender -b --factory-startup --python-exit-code 1 --python factory_clearance.py [-- verbose | selftest]
A moved roof section that rests on its walls, or turns on an edge it shares with the middle section, is a designed pair
(factory_geo.is_designed_pair); no other factory pair is exempt. `selftest` plants a box lying on the settled middle roof
section and expects the check to report it (PLANTED_CAUGHT), and expects the unplanted factory to be clean.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import factory_geo
import factory_states as layout
import structure_clearance as clearance
from harvester_geo import IRON, box_pts
from structure_kit import StructPart

PLANTED_WEAR = 25
PLANTED_AT = (0.30, 0.05)


def planted_findings():
    parts, _ = factory_geo.build(False, PLANTED_WEAR)
    planted = StructPart("planted", False)
    x, y = PLANTED_AT
    planted.box(box_pts(x - 0.05, x + 0.05, y - 0.05, y + 0.05, layout.LID_TOP, layout.LID_TOP + 0.05), IRON, drop=(), ch=0.0)
    planted.finish(len(parts))
    found = clearance.part_findings(parts + [planted], PLANTED_WEAR)
    return [key for key in found if "planted" in key]


def selftest():
    caught = planted_findings()
    clean = clearance.report(factory_geo) == 0
    print("PLANTED_CAUGHT" if caught and clean else f"SELFTEST_FAILED caught={caught} clean={clean}")
    sys.exit(0 if caught and clean else 1)


if __name__ == "__main__":
    selftest() if "selftest" in sys.argv else clearance.main(factory_geo)
