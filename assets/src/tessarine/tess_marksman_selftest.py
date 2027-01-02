#!/usr/bin/env python3
"""Self-test of the marksman checks that the infantry self-test does not cover (plain Python with numpy, no Blender).

nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/tess_marksman_selftest.py [units directory]"
Each rule is run on a planted defect and on a clean case: a cloak hem 0.01 from a leg must fail the hem rule and one 0.03 away
must pass, a cloak top pressed into the tunic must not count as a hem fault, a figure 0.39 wide must fail the class box and one
0.35 wide must pass, a bright untagged texel at the wreck must fail and a scorched one must pass, a flat cloak must fail the
bow rule and a bowed one pass, a pivot off the cloak's top edge must fail, tines with tips 0.01 apart must fail, a leg
through the rifle must fail, and a hidden-patch face on the outside of a box must fail while one inside it must pass. The
figure spec is exercised on the wreck GLB in the units directory: the clean spec passes, and a spec with the wrong triangle
target, the wrong smoke anchor, or a clearance module that reports a problem makes the check fail. Prints SELFTEST_PASS or the
failing case and exits 1.
"""

import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in (HERE, os.path.join(HERE, "..", "meridian")):
    sys.path.insert(0, folder)
import tess_figure_hidden as hidden
import tess_infantry_check as infantry_check
import tess_marksman_check as check
import tess_marksman_clearance as clearance
import tess_marksman_form_check as form
from tess_marksman_data import MODEL
from tess_marksman_spec import SPEC, box_problems

UNITS = os.path.normpath(os.path.join(HERE, "..", "..", "..", "public", "models", "tessarine", "units"))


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
    return len(box_problems(wide, 100, "t")) == 1 and not box_problems(right, 100, "t") and not box_problems(wide, 25, "t")


def case_wreck_cloth():
    bright, scorched = np.array([[0.9, 0.9, 0.85]]), np.array([[0.15, 0.15, 0.16]])
    return bool(check.scorch_problems(bright, "t")) and not check.scorch_problems(scorched, "t")


def case_bound_names():
    nodes = set(MODEL["parent"])
    return set(SPEC.canvas_parts) <= nodes and set(SPEC.frame_parts) <= nodes and set(check.CLOTH_NODES) <= nodes and set(MODEL["team_parts"]) <= nodes


def outer_skin(sag):
    """A cloak outer skin: 4 rows by 4 columns of quads facing -x, its middle drawn out by `sag` of a 0.18 span."""
    ys, zs = np.linspace(-0.09, 0.09, 5), (0.2, 0.3, 0.45, 0.5)

    def point(i, j):
        return (-0.14 - sag * 0.18 * (1 - (ys[i] / 0.09) ** 2), ys[i], zs[j])

    quads = [[point(i, j), point(i + 1, j + 1), point(i + 1, j)] for i in range(4) for j in range(3)]
    return np.array(quads + [[point(i, j), point(i, j + 1), point(i + 1, j + 1)] for i in range(4) for j in range(3)])


def case_cloak_bow():
    return bool(form.sag_problems(outer_skin(0.0), "t")) and not form.sag_problems(outer_skin(0.11), "t") and bool(form.sag_problems(outer_skin(0.3), "t"))


def case_cloak_pin():
    cloak = outer_skin(0.11)
    return bool(form.pin_problems(cloak, np.array([-0.13, 0.0, 0.54]), "t")) and not form.pin_problems(cloak, np.array([-0.13, 0.0, 0.5]), "t")


def tines(gap):
    """Two tine tips, each a triangle 0.04 wide at height 0.45, `gap` apart across x, with a foot at height 0.3."""
    half = 0.02 + gap / 2
    return np.array([[(x - 0.02, 0.0, 0.45), (x + 0.02, 0.0, 0.45), (x, 0.0, 0.3)] for x in (-half, half)])


def case_fork():
    return bool(form.fork_problems(tines(0.01), 0.0, "t")) and not form.fork_problems(tines(0.05), 0.0, "t")


def barrel(x0):
    """One triangle of a rifle whose edge runs 0.16 along x from `x0`."""
    return np.array([[(x0, 0.0, 0.35), (x0 + 0.16, 0.0, 0.35), (x0 + 0.16, 0.0, 0.4)]])


def case_weapon_leg():
    leg = wall(0.08, 0.2, 0.5)
    through, beside = {"leg_R": leg, "rifle": barrel(0.0)}, {"leg_R": leg, "rifle": barrel(0.1)}
    return bool(clearance.weapon_problems(through, "t")) and not clearance.weapon_problems(beside, "t")


def box_soup(top_hidden):
    """A closed 0.1 box around the model centre (12 triangles) and a 13th triangle in its middle; `top_hidden` flags its top two triangles as hidden."""
    low, high = np.array([-0.05, -0.05, 0.4]), np.array([0.05, 0.05, 0.5])
    corners = np.array([[low[0] if i & 1 == 0 else high[0], low[1] if i & 2 == 0 else high[1], low[2] if i & 4 == 0 else high[2]] for i in range(8)])
    faces = [(0, 1, 3), (0, 3, 2), (4, 7, 5), (4, 6, 7), (0, 5, 1), (0, 4, 5), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)]
    triangles = np.concatenate([corners[list(face)][None] for face in faces] + [corners[[0, 3, 7]][None] * 0.5 + np.array([0.0, 0.0, 0.225])])
    flags = np.zeros(len(triangles), bool)
    flags[[2, 3] if top_hidden else [12]] = True
    return triangles, flags, np.array(["box"] * len(triangles))


def case_hidden_patch():
    outside, inside = box_soup(True), box_soup(False)
    return bool(hidden.hidden_problems(*outside, "t")) and not hidden.hidden_problems(*inside, "t")


class PlantedClearance:
    @staticmethod
    def clearance_problems(soup, team, label, wear):
        return [f"{label}: planted"]


def spec_problems(spec):
    """What the shared checks that read the spec's triangle target, smoke anchor and clearance module say of the wreck GLB."""
    directory = UNITS if len(sys.argv) < 2 else sys.argv[1]
    document = json.load(open(os.path.join(directory, MODEL["id"] + "-anim.json")))
    glb, label = infantry_check.state_glb(directory, spec, 0), "wreck"
    return {
        "triangles": infantry_check.triangle_problems(glb, spec, label),
        "anchors": infantry_check.anchor_problems(glb, spec, 0, label),
        "clearance": infantry_check.geometry_problems(glb, spec, document, 0, label),
    }


def case_spec_is_read():
    clean = spec_problems(SPEC)
    wrong = {"triangles": SPEC._replace(tri_target=10), "anchors": SPEC._replace(smoke_anchor="smoke_pack"), "clearance": SPEC._replace(clearance=PlantedClearance)}
    return not any(clean.values()) and all(spec_problems(spec)[name] for name, spec in wrong.items())


CASES = {
    "a cloak hem 0.01 from a leg fails and one 0.03 away passes, and the wreck has no hem rule": case_hem_rule,
    "a cloak top pressed into the tunic is not a hem fault": case_top_is_not_hem,
    "a figure 0.39 wide fails the class box at wear 100 and one 0.35 wide passes": case_box,
    "a bright untagged texel at the wreck fails and a scorched one passes": case_wreck_cloth,
    "every part name the spec names is a node of the model": case_bound_names,
    "a flat or over-bowed cloak fails the bow rule and a 11% bow passes": case_cloak_bow,
    "a cloak pivot off its top edge fails": case_cloak_pin,
    "rest tines with tips 0.01 apart fail and 0.05 apart pass": case_fork,
    "a leg through the rifle fails and one beside it passes": case_weapon_leg,
    "a hidden-patch face on the outside of a box fails and one inside passes": case_hidden_patch,
    "the wreck passes with the marksman spec and fails with a wrong triangle target, smoke anchor or clearance module": case_spec_is_read,
}


def main():
    failed = [name for name, case in CASES.items() if not case()]
    for name in failed:
        print("SELFTEST_FAIL", name)
    print("SELFTEST_PASS" if not failed else f"SELFTEST_FAIL {len(failed)}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
