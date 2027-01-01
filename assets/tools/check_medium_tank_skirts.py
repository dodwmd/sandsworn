"""Regression check for the medium tank skirt segments (recipe 3b: no identity-keyed state).

blender -b --factory-startup --python-exit-code 1 --python check_medium_tank_skirts.py
Builds every wear state at low and high poly and asserts that each skirt part holds exactly the faces of its
standalone segments, and that unswung segments stay in their z band 0.13..0.31 whatever swings beside them.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "src", "meridian"))
import medium_tank_geo as geo

TOL = 1e-4
BAND = (0.13, 0.31)
WEARS = (100, 60, 25, 0)


def segment_heights(skirt, k):
    y0, y1 = geo.SKIRT_SEGS[k]
    return [v.co.z for v in skirt.bm.verts if y0 - TOL <= v.co.y <= y1 + TOL]


def present_segments(wear, side):
    return [k for k in range(len(geo.SKIRT_SEGS)) if k not in geo.missing_skirts(wear, side)]


def check(hp, wear, side):
    label = f"hp={hp} wear={wear} side={side}"
    skirt = geo.skirt_part(hp, side, wear)
    expected = sum(len(geo.skirt_segment(hp, side, wear, k).bm.faces) for k in present_segments(wear, side))
    assert len(skirt.bm.faces) == expected, f"{label}: {len(skirt.bm.faces)} faces, expected {expected}"
    for k in present_segments(wear, side):
        if geo.SWING.get((wear, 1 if side > 0 else 0, k)):
            continue
        zs = segment_heights(skirt, k)
        assert abs(min(zs) - BAND[0]) < TOL and abs(max(zs) - BAND[1]) < TOL, f"{label} segment {k}: z {min(zs):.4f}..{max(zs):.4f}"


def main():
    for hp in (False, True):
        for wear in WEARS:
            for side in (-1, 1):
                check(hp, wear, side)
    print("SKIRTS_OK")


main()
