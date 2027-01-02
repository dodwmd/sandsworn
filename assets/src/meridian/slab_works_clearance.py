"""Bake-cage clearance of the slab-works low poly in every wear state (the check is structure_clearance's).

blender -b --factory-startup --python-exit-code 1 --python slab_works_clearance.py [-- verbose]
GAP and CONTACT findings are reported as in structure_clearance. The underside of a moved vent or stack over its support
(OPEN_WEDGES) is not reported. The door and the gantry carriage are checked in their damaged pose (their node transform).
"""

import os
import sys
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import slab_works_geo as geo
import structure_clearance as clearance

OPEN_WEDGES = {("vent_0", "roof_1"), ("vent_1", "roof_1"), ("stack", "roof_2")}


def is_open_wedge(wear, own, other):
    """A moved part keeps its underside over its support, so the opening between them is the damage, not a cage defect."""
    return any({own, other} == {mover, support} and not geo.is_settled(mover, wear) for mover, support in OPEN_WEDGES)


def is_designed_finding(wear, _parts, finding):
    _, own, other, _ = finding
    return is_open_wedge(wear, own, other)


MODEL = SimpleNamespace(build=geo.build, is_designed_finding=is_designed_finding)

if __name__ == "__main__":
    clearance.main(MODEL)
