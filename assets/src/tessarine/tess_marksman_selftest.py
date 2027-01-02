#!/usr/bin/env python3
"""Self-test of the marksman checks that the infantry self-test does not cover (plain Python with numpy, no Blender, no GLB).

nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/tess_marksman_selftest.py"
Each rule is run on a planted defect and on a clean case: a cloak hem 0.01 from a leg must fail the hem rule and one 0.03 away
must pass, a cloak top pressed into the tunic must not count as a hem fault, a figure 0.39 wide must fail the class box and one
0.35 wide must pass, a bright untagged texel at the wreck must fail and a scorched one must pass, and the canvas parts and frame
parts the check binds must all be nodes of the model. Prints SELFTEST_PASS or the failing case and exits 1.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in (HERE, os.path.join(HERE, "..", "meridian")):
    sys.path.insert(0, folder)
import tess_marksman_check as check
import tess_marksman_clearance as clearance
from tess_marksman_data import MODEL


def wall(x, z0, z1):
    """Two near-vertical triangles of a cloak at x, between heights z0 and z1."""
    return np.array([[(x, -0.05, z0), (x, 0.05, z0), (x, 0.05, z1)], [(x, -0.05, z0), (x, 0.05, z1), (x, -0.05, z1)]])


def case_hem_rule():
    leg = wall(-0.105, 0.05, 0.35)
    near, far = {"mantle": wall(-0.115, 0.2, 0.4), "leg_L": leg}, {"mantle": wall(-0.135, 0.2, 0.4), "leg_L": leg}
    return bool(clearance.rim_problems(near, "t", 100)) and not clearance.rim_problems(far, "t", 100) and not clearance.rim_problems(near, "t", 0)


def case_top_is_not_hem():
    pressed = {"mantle": wall(-0.115, 0.48, 0.52), "torso": wall(-0.112, 0.4, 0.7)}
    return not clearance.rim_problems(pressed, "t", 100)


def case_box():
    wide, right = np.array([0.39, 0.6, 0.9]), np.array([0.35, 0.6, 0.9])
    return len(check.box_problems(wide, 100, "t")) == 1 and not check.box_problems(right, 100, "t") and not check.box_problems(wide, 25, "t")


def case_wreck_cloth():
    bright, scorched = np.array([[0.9, 0.9, 0.85]]), np.array([[0.15, 0.15, 0.16]])
    return bool(check.scorch_problems(bright, "t")) and not check.scorch_problems(scorched, "t")


def case_bound_names():
    nodes = set(MODEL["parent"])
    return set(check.CANVAS_PARTS) <= nodes and set(check.FRAME_PARTS) <= nodes and set(check.CLOTH_NODES) <= nodes and set(MODEL["team_parts"]) <= nodes


CASES = {
    "a cloak hem 0.01 from a leg fails and one 0.03 away passes, and the wreck has no hem rule": case_hem_rule,
    "a cloak top pressed into the tunic is not a hem fault": case_top_is_not_hem,
    "a figure 0.39 wide fails the class box at wear 100 and one 0.35 wide passes": case_box,
    "a bright untagged texel at the wreck fails and a scorched one passes": case_wreck_cloth,
    "every part name the check binds is a node of the model": case_bound_names,
}


def main():
    failed = [name for name, case in CASES.items() if not case()]
    for name in failed:
        print("SELFTEST_FAIL", name)
    print("SELFTEST_PASS" if not failed else f"SELFTEST_FAIL {len(failed)}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
