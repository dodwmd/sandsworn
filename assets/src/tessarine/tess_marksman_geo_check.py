"""Geometry checks on the built marksman low poly, before any bake or export (runs inside Blender, no maps needed).

blender -b --factory-startup --python-exit-code 1 --python assets/src/tessarine/tess_marksman_geo_check.py
Builds the four wear states and runs the geometry rules of tess_marksman_check on them in the rest pose and in every walk and
fire pose of the clip: a sealed skin, no floating piece, a cloak hem that clears the body, TEAM cloth that nothing cuts, TEAM
panels at least 0.12 across, the class box within 5% and the triangle budget. Prints GEO_PASS, or one FAIL line per problem and
exits 1.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/tessarine/tess_marksman_geo_check.py")))
for folder in (os.path.normpath(os.path.join(HERE, "..", "meridian")), HERE):
    if folder not in sys.path:
        sys.path.insert(0, folder)
import figure_clip as clip
import tess_infantry_panels as panels
import tess_infantry_pieces as pieces
import tess_infantry_rig as rig
import tess_infantry_seal as seal
import tess_marksman_clearance as clearance
import tess_marksman_geo as geo
from figure_data import STATE_ORDER
from tess_marksman_data import MODEL

TRI_TARGET = 600
BOX_TOLERANCE = 0.05
LIVING_BOX = dict(zip("xyz", MODEL["box"]))


def clip_document(skeleton):
    legs = {name: (skeleton.pivots[name], skeleton.triangles[name].reshape(-1, 3)) for name in ("leg_L", "leg_R")}
    return clip.clip_document(MODEL, legs)


def box_problems(triangles, wear, label):
    points = triangles.reshape(-1, 3)
    size = points.max(axis=0) - points.min(axis=0)
    print(f"BOX {label} x {size[0]:.3f} y {size[1]:.3f} z {size[2]:.3f}")
    if wear != 100:
        return []
    return [f"{label}: {axis} size {size[i]:.3f} is not {LIVING_BOX[axis]} within {100 * BOX_TOLERANCE:.0f}%" for i, axis in enumerate("xyz") if abs(size[i] - LIVING_BOX[axis]) > BOX_TOLERANCE * LIVING_BOX[axis]]


def state_problems(wear):
    parts, _ = geo.build(False, wear)
    skeleton = rig.rig_from_parts(parts, MODEL)
    label = f"wear {wear}"
    total = sum(len(triangles) for triangles in skeleton.triangles.values())
    print(f"TRIANGLES {label} {total}")
    problems = [f"{label}: {total} triangles over {TRI_TARGET}"] if total > TRI_TARGET else []
    problems += box_problems(rig.all_triangles(skeleton.triangles), wear, label)
    if wear:
        problems += panels.width_problems(skeleton.triangles, skeleton.team, MODEL["team_parts"], label)
    for pose, soup in rig.poses(skeleton, clip_document(skeleton), wear):
        where = f"{label} {pose}"
        problems += seal.seal_problems(rig.all_triangles(soup), where) + pieces.floating_problems(soup, where)
        problems += clearance.clearance_problems(soup, skeleton.team, where, wear)
    return problems


def main():
    problems = [line for wear in STATE_ORDER for line in state_problems(wear)]
    for line in problems:
        print("FAIL", line)
    print("GEO_PASS" if not problems else f"GEO_FAIL {len(problems)}")
    sys.exit(1 if problems else 0)


main()
