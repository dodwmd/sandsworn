"""Bake-cage clearance of the factory low poly in every wear state (the rule is structure_clearance's).

blender -b --factory-startup --python-exit-code 1 --python factory_clearance.py [-- verbose | selftest]
The only exempt finding is the wedge of a sagged roof section at the edge it hinges on (factory_geo.is_designed_finding): a GAP
with the middle roof section on a face at that edge. `selftest` plants a box lying on the settled middle roof section, named
`planted` and then named as the sagged section (away from its joint, where a declared pair must still be reported), and expects
both to be reported (PLANTED_CAUGHT) and the unplanted factory to be clean.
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
PLANTED_NAMES = ("planted", layout.SAGGING_ROOF)


def planted_box(name, pivot, index):
    planted = StructPart(name, False, pivot=pivot)
    x, y = PLANTED_AT
    planted.box(box_pts(x - 0.05, x + 0.05, y - 0.05, y + 0.05, layout.LID_TOP, layout.LID_TOP + 0.05), IRON, drop=(), ch=0.0)
    planted.finish(index)
    return planted


def planted_findings(name):
    """Findings of the unplanted factory with a box named `name` added (it replaces the part of that name)."""
    parts, _ = factory_geo.build(False, PLANTED_WEAR)
    by_name = {part.name: part for part in parts}
    pivot = by_name[name].pivot if name in by_name else (0.0, 0.0, 0.0)
    parts = [part for part in parts if part.name != name]
    parts.append(planted_box(name, pivot, len(parts)))
    by_name = {part.name: part for part in parts}

    def designed(finding):
        return factory_geo.is_designed_finding(PLANTED_WEAR, by_name, finding)

    return [key for key in clearance.part_findings(parts, PLANTED_WEAR, designed) if name in key]


def selftest():
    caught = {name: planted_findings(name) for name in PLANTED_NAMES}
    clean = clearance.report(factory_geo) == 0
    ok = all(caught.values()) and clean
    print("PLANTED_CAUGHT" if ok else f"SELFTEST_FAILED caught={caught} clean={clean}")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    selftest() if "selftest" in sys.argv else clearance.main(factory_geo)
