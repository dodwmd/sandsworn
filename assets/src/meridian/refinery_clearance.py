"""Bake-cage clearance and crossings of the refinery low poly in every wear state (the cage rule is structure_clearance's).

blender -b --factory-startup --python-exit-code 1 --python refinery_clearance.py [-- verbose | selftest]
No cage finding is designed: every GAP and CONTACT is reported. A CROSS is a pair of parts whose triangles cross (the solids
overlap); the designed overlaps are the gallery ends in the silo and the tower, the trestle posts in the gallery and the head
round the gantry posts, nothing else. `selftest` plants a box on the roof of the south shed three ways and expects each to be
reported (PLANTED_CAUGHT): a box lying on it named `planted`, the same box named as a part it replaces (the box takes that part's
place in the part list, so it carries the replaced part's index, as in the build), and a box sunk through its top. The unplanted
refinery must be clean.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import refinery_crossings as crossings
import refinery_geo
import structure_clearance as clearance
from harvester_geo import IRON, box_pts
from structure_kit import StructPart

DESIGNED_CROSSINGS = {
    frozenset(pair) for pair in (
        ("gallery", "silo"), ("gallery", "silo_cap"), ("gallery", "tower"), ("gallery", "tower_roof"), ("gallery", "gallery_posts"),
        ("gantry_head", "gantry_legs"),
    )
}
PLANTED_WEAR = 100
PLANTED_AT = (-0.02, -0.56)
PLANTED_SIZE = 0.05
HOST = "roof_s"
REPLACED = "vent_0"


def report():
    total = 0
    for wear in clearance.ORDER:
        parts, _ = refinery_geo.build(False, wear)
        for (kind, _, own, other), (distance, count, centre) in sorted(clearance.part_findings(parts, wear).items()):
            total += 1
            where = f" at {[round(c, 3) for c in centre]}" if clearance.VERBOSE else ""
            print(f"{kind} wear={wear} {own} -> {other} nearest {distance:.4f} faces {count}{where}")
        for a, b in crossings.crossing_pairs(parts, DESIGNED_CROSSINGS):
            total += 1
            print(f"CROSS wear={wear} {a} <-> {b}")
    return total


def planted_box(name, pivot, index, sink=0.0):
    planted = StructPart(name, False, pivot=pivot)
    x, y = PLANTED_AT
    z = refinery_geo.roof_top("shed_s") - sink
    planted.box(box_pts(x - PLANTED_SIZE, x + PLANTED_SIZE, y - PLANTED_SIZE, y + PLANTED_SIZE, z, z + 0.05 + sink), IRON, drop=(), ch=0.0)
    planted.finish(index)
    return planted


def planted_parts(replaced, sink):
    """The refinery with a box on the south roof: added as `planted`, or in the place of the part `replaced`."""
    parts, _ = refinery_geo.build(False, PLANTED_WEAR)
    if replaced is None:
        parts.append(planted_box("planted", (0.0, 0.0, 0.0), len(parts), sink))
        return parts, "planted"
    index = [part.name for part in parts].index(replaced)
    parts[index] = planted_box(replaced, parts[index].pivot, index, sink)
    return parts, replaced


def planted_findings(replaced, sink):
    """Findings of the planted box against the roof: the kind of each and whether the solids cross."""
    parts, name = planted_parts(replaced, sink)
    found = [key[0] for key in clearance.part_findings(parts, PLANTED_WEAR) if key[2] == name and key[3] == HOST]
    return found + (["CROSS"] if any(name in pair and HOST in pair for pair in crossings.crossing_pairs(parts, DESIGNED_CROSSINGS)) else [])


def selftest():
    plants = {"lying": (None, 0.0), "replacing": (REPLACED, 0.0), "sunk": (None, 0.03)}
    expected = {"lying": "CONTACT", "replacing": "CONTACT", "sunk": "CROSS"}
    caught = {label: expected[label] in planted_findings(*plant) for label, plant in plants.items()}
    clean = report() == 0
    ok = all(caught.values()) and clean
    print("PLANTED_CAUGHT" if ok else f"SELFTEST_FAILED caught={caught} clean={clean}")
    sys.exit(0 if ok else 1)


def main():
    total = report()
    print("CLEARANCE_OK" if not total else f"CLEARANCE_FAILED {total}")
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    selftest() if "selftest" in sys.argv else main()
