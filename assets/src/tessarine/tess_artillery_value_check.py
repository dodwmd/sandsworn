"""Chapter 11 section 3 value split of the Tessarine artillery, measured on the base albedo before the 45% AO multiply.

The pre-AO albedo, the camera-visible area weights and the RTS pixel raster are the scout buggy's (tess_buggy_value_check): every
triangle is weighted by the area the camera sees of it from 16 azimuths at 30 and 45 degrees, so a face behind another one counts
for nothing, and the RTS view reads the covered pixels of the 1920 x 1080 frame at 22 tiles over 8 azimuths. Each reading is taken
with the TEAM triangles counted and with them left out; this module adds the frame-tube mean on the same camera-visible weights
(a tube face under a pedestal or the bin weighs nothing) and the printing of the states the rule does not gate.

python3 tess_artillery_value_check.py <wear> <glb>   prints the readings and exits 1 when the split fails at that wear.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import meridian_bulwark_tank_check as kit
import tess_buggy_value_check as camera
import tess_lifter_value as surface

LIGHT_MIN, DARK_MAX, MID = camera.LIGHT, surface.DARK_MAX, camera.MID
LIGHT_SHARE_MIN, MID_SHARE_MAX = camera.LIGHT_SHARE_MIN, camera.MID_SHARE_MAX
TEAM_LEFT_OUT_GATED = camera.TEAM_LEFT_OUT_GATED
FRAME_NODE = "artillery_hull"


def frame_mean(glb):
    """Mean pre-AO luminance of the frame tubes, weighted by the area the camera sees of each triangle."""
    surf, lum = camera.surface(glb), camera.luminance_image(glb)
    names = np.concatenate([[glb.nodes[i]["name"]] * len(kit.world_triangles(glb, i)) for i in glb.mesh_nodes()])
    frame = names == FRAME_NODE
    rows, cols = camera.texel_positions(surf.uvs[frame])
    return float((lum[rows, cols].mean(axis=1) * surf.weight[frame]).sum() / surf.weight[frame].sum())


def readings(glb):
    """{label: (area (light, mid), RTS pixels (light, mid))} with the TEAM triangles counted and left out."""
    surf, lum = camera.surface(glb), camera.luminance_image(glb)
    zone = camera.team_zone(surf)
    out = {}
    for count_team, label in ((True, "TEAM counted"), (False, "TEAM left out")):
        keep = np.ones(len(surf.weight), bool) if count_team else ~surf.team
        out[label] = (camera.split_of(surf, lum, keep)[:2], camera.pixel_split(surf, lum, zone, count_team)[:2])
    return out


def split_problems(found, wear):
    """Messages for the gated readings of one state; TEAM left out is gated only at the states in TEAM_LEFT_OUT_GATED."""
    problems = []
    for label, (area, rts) in found.items():
        if label == "TEAM counted" or wear in TEAM_LEFT_OUT_GATED:
            problems += camera.split_problems(f"wear {wear} visible area, {label}", *area)
            problems += camera.split_problems(f"wear {wear} RTS pixels, {label}", *rts)
    return problems


def print_readings(found, wear):
    for label, (area, rts) in found.items():
        print(f"VALUE_SPLIT wear {wear} {label}: visible area light {100 * area[0]:.1f}% mid {100 * area[1]:.1f}% | RTS pixels light {100 * rts[0]:.1f}% mid {100 * rts[1]:.1f}%")


def main():
    wear, glb = int(sys.argv[1]), kit.Glb(sys.argv[2])
    found = readings(glb)
    print_readings(found, wear)
    problems = split_problems(found, wear)
    print("\n".join(problems) if problems else "VALUE_OK")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
