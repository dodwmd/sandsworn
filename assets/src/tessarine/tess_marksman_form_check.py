"""Form rules of the marksman on its committed GLBs (numpy only): the cloak bow, the cloak pin and the forked rest.

The cloak is a hung slab (chapter 11 row A, T3): across its width its outer skin bows `SAG_MIN` to `SAG_MAX` of the span, at every
row from the top edge to the hem and over the TEAM panel too. The cloak pivot is at its top edge (the edge it swings from). The
rest is forked: a pole whose two tines end a clear `FORK_GAP_MIN` apart, one each side of the barrel. The pole and tine diameter
(0.04) is below the 0.12 member minimum like the rifle barrel (0.06); it is recorded for the owner, not gated.
"""

import numpy as np

import tess_infantry_clearance as shared
import tess_infantry_rig as rig

SAG_MIN, SAG_MAX = 0.08, 0.15
OUTER_NORMAL_X = -0.3
ROW_DECIMALS = 4
PIVOT_TOLERANCE = 0.005
FORK_GAP_MIN = 0.02
TINE_PART = "rest"
LEVEL_BAND = 0.01


def outer_points(triangles):
    """Corners of the triangles that face outward (normal x below -0.3), as (n, 3)."""
    return triangles[shared.unit_normals(triangles)[:, 0] < OUTER_NORMAL_X].reshape(-1, 3)


def row_sags(triangles):
    """{row height: (span, sag)} of the outer skin: the span across the row and how far its middle bows outward from the chord of its ends."""
    points = outer_points(triangles)
    rows = {}
    for height in np.unique(points[:, 2].round(ROW_DECIMALS)):
        row = points[points[:, 2].round(ROW_DECIMALS) == height]
        first, last = row[row[:, 1].argmin()], row[row[:, 1].argmax()]
        span = float(last[1] - first[1])
        chord = np.interp(row[:, 1], [first[1], last[1]], [first[0], last[0]])
        rows[float(height)] = (span, float((chord - row[:, 0]).max()))
    return rows


def sag_problems(triangles, label):
    problems, rows = [], row_sags(triangles)
    for height, (span, sag) in rows.items():
        print(f"CLOAK_SAG {label} z {height:.3f} span {span:.3f} sag {sag:.4f} = {100 * sag / span:.1f}%")
        if not SAG_MIN <= sag / span <= SAG_MAX:
            problems.append(f"{label}: cloak sag {100 * sag / span:.1f}% of the span at z {height:.3f}, outside {100 * SAG_MIN:.0f}-{100 * SAG_MAX:.0f}%")
    return problems or ([] if len(rows) > 3 else [f"{label}: cloak outer skin has {len(rows)} rows, too few to bow"])


def pin_problems(triangles, pivot, label):
    """The cloak swings about its top edge: the pivot height is within `PIVOT_TOLERANCE` of the highest point of the cloak."""
    top = float(triangles.reshape(-1, 3)[:, 2].max())
    print(f"CLOAK_PIN {label} pivot z {pivot[2]:.3f} top z {top:.3f}")
    return [f"{label}: cloak pivot z {pivot[2]:.3f} is not its top edge {top:.3f}"] if abs(pivot[2] - top) > PIVOT_TOLERANCE else []


def near_level(points, height):
    """The x of the corners within `LEVEL_BAND` of a height."""
    return points[np.abs(points[:, 2] - height) < LEVEL_BAND][:, 0]


def fork_gap(triangles, pivot_x):
    """Clear gap across x between the two tine tips of the rest (the corners within `LEVEL_BAND` of its highest corner)."""
    points = triangles.reshape(-1, 3)
    tips = near_level(points, points[:, 2].max())
    return float(tips[tips >= pivot_x].min() - tips[tips < pivot_x].max())


def fork_problems(triangles, pivot_x, label):
    gap = fork_gap(triangles, pivot_x)
    print(f"REST_FORK {label} clear gap between the tine tips {gap:.3f}")
    return [f"{label}: rest tine tips are {gap:.3f} apart, under {FORK_GAP_MIN}"] if gap < FORK_GAP_MIN else []


def form_problems(glb, wear, label):
    skeleton = rig.rig_from_glb(glb)
    problems = []
    if wear == 100:
        problems += sag_problems(skeleton.triangles["mantle"], label) + pin_problems(skeleton.triangles["mantle"], skeleton.pivots["mantle"], label)
    if TINE_PART in skeleton.triangles:
        problems += fork_problems(skeleton.triangles[TINE_PART], skeleton.pivots[TINE_PART][0], label)
    return problems
