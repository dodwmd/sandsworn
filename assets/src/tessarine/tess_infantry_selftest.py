#!/usr/bin/env python3
"""Self-test of the Tessarine infantry checks on planted defects (plain Python with numpy, no Blender, no GLB).

nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/tess_infantry_selftest.py"
Each rule of tess_infantry_check is run on a small soup that has the defect and on one that has not: an open box must leak in the
seal raster and a closed one not, a box that floats must be reported and one that overlaps must not, a strip 0.04 across must fail
the TEAM width rule and a patch 0.14 across must pass, an edge through a TEAM triangle must be counted. Prints SELFTEST_PASS or
the failing case and exits 1.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in (HERE, os.path.join(HERE, "..", "meridian")):
    sys.path.insert(0, folder)
import tess_infantry_check as check
import tess_infantry_clearance as clearance
import tess_infantry_color as color
import tess_infantry_maps_check as maps
import tess_infantry_mesh as mesh
import tess_infantry_palette as pal
import tess_infantry_panels as panels
import tess_infantry_pieces as pieces
import tess_infantry_salt as salt
import tess_infantry_seal as seal
import tess_infantry_value as value

BOX_FACES = (((0, 2, 1), (0, 3, 2)), ((4, 5, 6), (4, 6, 7)), ((0, 1, 5), (0, 5, 4)), ((1, 2, 6), (1, 6, 5)), ((2, 3, 7), (2, 7, 6)), ((3, 0, 4), (3, 4, 7)))
TOP_FACE = 1


def box(low, high, open_top=False):
    """Outward-wound triangles (n, 3, 3) of an axis-aligned box, without its top face when `open_top`."""
    (x0, y0, z0), (x1, y1, z1) = low, high
    corners = np.array([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]])
    faces = [tri for index, pair in enumerate(BOX_FACES) if not (open_top and index == TOP_FACE) for tri in pair]
    return corners[np.array(faces)]


def strip(width, length=0.4):
    """Two TEAM triangles forming a flat strip `width` wide."""
    a, b, c, d = (0.0, 0.0, 0.0), (length, 0.0, 0.0), (length, width, 0.0), (0.0, width, 0.0)
    return np.array([[a, b, c], [a, c, d]])


def case_seal():
    closed = box((-0.2, -0.2, 0.0), (0.2, 0.2, 0.4))
    opened = box((-0.2, -0.2, 0.0), (0.2, 0.2, 0.4), open_top=True)
    return not seal.seal_problems(closed, "closed") and bool(seal.seal_problems(opened, "open"))


def case_floating():
    hips = box((-0.1, -0.1, 0.0), (0.1, 0.1, 0.3))
    touching = box((0.05, -0.05, 0.1), (0.2, 0.05, 0.2))
    apart = box((0.3, -0.05, 0.1), (0.4, 0.05, 0.2))
    return not pieces.floating_problems({"hips": hips, "arm": touching}, "t") and bool(pieces.floating_problems({"hips": hips, "arm": apart}, "t"))


def case_ground():
    hips = box((-0.1, -0.1, 0.5), (0.1, 0.1, 0.8))
    lying = box((0.3, -0.05, 0.0), (0.4, 0.05, 0.05))
    return not pieces.floating_problems({"hips": hips, "rifle": lying}, "t")


def case_width():
    thin, wide = strip(0.04), strip(0.14)
    return panels.panel_width(thin) < 0.05 and panels.panel_width(wide) > 0.13


def case_cut():
    team = {"flap": np.array([True, True]), "pole": np.array([False] * 12)}
    cut = {"flap": strip(0.2), "pole": box((0.1, 0.05, -0.1), (0.15, 0.1, 0.1))}
    clear = {"flap": strip(0.2), "pole": box((0.1, 0.05, 0.3), (0.15, 0.1, 0.5))}
    return bool(clearance.team_cut_problems(cut, team, "t")) and not clearance.team_cut_problems(clear, team, "t")


def case_mesh():
    lower, upper = strip(0.2), strip(0.2) + np.array([0.0, 0.0, 0.05])
    return abs(mesh.gap(lower, upper) - 0.05) < 1e-6


def case_value():
    weights = {"visible": np.array([1.0, 1.0]), "textured": np.array([1.0, 1.0])}
    parts = {"leg_L": (weights, np.full((2, 4), 0.2)), "coat": (weights, np.full((2, 4), 0.5))}
    light, mid, _, excess = value.split(parts, "visible")
    return abs(light - 0.5) < 1e-9 and abs(mid - 0.5) < 1e-9 and abs(excess - 1.0) < 1e-9


def packed_base(albedo_linear, occlusion):
    """The base colour map value the bake writes for a grey albedo: the encoded albedo times 1 - 0.45 * (1 - AO)."""
    return color.to_srgb(albedo_linear) * (1.0 - value.AO_STRENGTH * (1.0 - occlusion))


def case_pre_ao():
    occlusion = np.full((4, 4), 0.5)
    base = packed_base(0.5, occlusion)
    rebuilt = value.pre_ao_luminance(np.stack([base] * 3, axis=-1), occlusion)
    return bool(np.allclose(rebuilt, 0.5, atol=1e-6))


def case_dark_canvas():
    weights = {"visible": np.ones(4), "textured": np.ones(4)}
    frame = np.full((4, 4), 0.03)
    for albedo, dark_canvas_fails in ((0.5, False), (0.28, True)):
        parts = {"leg_L": (weights, frame), "coat": (weights, np.full((4, 4), albedo))}
        if bool(value.weighting_problems(parts, 100, "t")) != dark_canvas_fails:
            return False
    return True


def case_info_does_not_gate():
    frame = {"visible": np.full(4, 0.01), "textured": np.full(4, 0.01)}
    coat = {"visible": np.ones(4), "textured": np.array([0.0, 0.0, 0.0, 1.0])}
    parts = {"leg_L": (frame, np.full((4, 4), 0.03)), "coat": (coat, np.array([[0.5] * 4] * 3 + [[0.2] * 4]))}
    info_fails = any(not holds for holds, _ in value.rules(100, *value.split(parts, value.INFO)))
    return info_fails and not value.weighting_problems(parts, 100, "t")


def case_salt():
    canvas = np.array([[pal.hex_rgb(pal.HEX[pal.CANVAS])]])
    tape = np.array([[pal.hex_rgb(pal.HEX[pal.SALT])]])
    weights = {"visible": np.ones(4), "textured": np.ones(4)}
    clean = {"coat": (weights, np.zeros((4, 4)))}
    taped = {"coat": (weights, np.array([[1.0] * 4] * 2 + [[0.0] * 4] * 2))}
    found = salt.nearest_is_salt(np.concatenate([canvas, tape], axis=0))[:, 0]
    return found.tolist() == [False, True] and not salt.share_problems(salt.salt_shares(clean), "t") and len(salt.share_problems(salt.salt_shares(taped), "t")) == 2


def case_canvas():
    true_canvas = np.array(pal.hex_rgb(pal.HEX[pal.CANVAS]))
    brightened = color.to_srgb(color.to_linear(true_canvas) * 1.9)
    exact, sands = maps.canvas_deltas(true_canvas)
    drifted, _ = maps.canvas_deltas(brightened)
    return exact < 0.01 and drifted > pal.CANVAS_DELTA_E_MAX and min(sands.values()) > pal.SAND_DELTA_E_MIN


def case_floor():
    weak = {0: 0.2, 45: 0.16, 90: 0.001, 135: 0.15}
    even = {0: 0.2, 45: 0.16, 90: 0.12, 135: 0.15}
    return bool(check.share_floor_problems(weak, "t")) and not check.share_floor_problems(even, "t")


def case_placement():
    roof = np.array([[(0.0, 0.0, 0.0), (0.2, 0.0, 0.0), (0.2, 0.2, 0.0)]])
    wall = np.array([[(0.0, 0.0, 0.0), (0.0, 0.0, 0.2), (0.2, 0.0, 0.0)]])
    walls_only = check.placement_problems(wall, np.array([True]), "walls")
    placed = check.placement_problems(np.concatenate([roof, wall, wall[:, ::-1]]), np.array([True] * 3), "placed")
    return bool(walls_only) and not placed


CASES = {
    "an open box leaks and a closed one does not": case_seal,
    "a floating box is reported, an overlapping one is not": case_floating,
    "a piece lying on the ground is supported": case_ground,
    "a strip 0.04 across fails the width and a patch 0.14 passes": case_width,
    "an edge through a TEAM triangle is counted": case_cut,
    "the mesh gap of two strips 0.05 apart is 0.05": case_mesh,
    "the value split reads area shares": case_value,
    "the albedo is rebuilt from the base map and the AO": case_pre_ao,
    "a canvas too dark for the light share fails the value check under the gated weighting": case_dark_canvas,
    "a textured-area weighting that would fail does not gate the value check": case_info_does_not_gate,
    "a salt share of 50% fails under both weightings, a clean coat passes, and salt is told from canvas": case_salt,
    "a canvas brightened 1.9 times drifts off the palette, the palette canvas does not": case_canvas,
    "a TEAM share of 0.1% at one azimuth fails the floor": case_floor,
    "TEAM on walls only fails the placement rule": case_placement,
}


def main():
    failed = [name for name, case in CASES.items() if not case()]
    for name in failed:
        print("SELFTEST_FAIL", name)
    print("SELFTEST_PASS" if not failed else f"SELFTEST_FAIL {len(failed)}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
