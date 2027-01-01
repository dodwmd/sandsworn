"""The ridge skiff rig as one composition: a raked mast carrying the tall TEAM sail, and a jib hung on the stay.

One set of layout numbers places every piece: the mast foot amidships on the deck, the mast raked hard aft like a lateen yard, the sail from the
mast foot and head down to a clew near the stern, the stay ribbon from the mast head to the port float nose with the jib cloth
hung from it. The mast is 0.15 across (the T1 member minimum), the stay is a 0.15 face-on ribbon (a sheet, chapter 11 T1), the
sail is the tallest and largest shape, and the launcher, the floats and the deck stay below it.
"""

import math

from ridge_skiff_part import CANVAS, CORD, SAGE, SPAR, TEAM, SkiffPart, V, ring_points, slab_triangle

MAST_APOTHEM = 0.075
MAST_FOOT, MAST_HEAD = (0.0, 0.12, 0.22), (0.0, -0.12, 0.44)
MAST_CAP_LENGTH, MAST_CAP_SCALE = 0.03, 0.55
MAST_BANDS = (0.0, 0.12, 0.88, 1.0)
MAST_REGIONS = (SPAR, CANVAS, SPAR, CORD)
SAIL_HEAD = (0.0, -0.15, 0.495)
SAIL_FOOT_Z, SAIL_CLEW_Y = 0.27, -0.46
SAIL_BULGE = 0.052
SLAB = 0.04
STAY_START, STAY_END = (0.0, -0.10, 0.475), (-0.285, 0.28, 0.305)
STAY_RIBBON = (0.04, 0.15)
STAY_SAG = {None: 0.0, "slack": 0.08}
STAY_SEGMENTS = 4
JIB_CLEW = (-0.06, 0.19, 0.33)
JIB_HOLES = (("u", 2, 0),)


def mast_frame():
    """Mast axis direction and the two unit vectors square to it (one of them across the hull, one in the centre plane)."""
    axis = (V(*MAST_HEAD) - V(*MAST_FOOT)).normalized()
    return axis, V(1, 0, 0), axis.cross(V(1, 0, 0))


def mast(hp):
    """A raked spar 0.15 across, square to its axis: bare dark at both ends, canvas-sleeved between, with a narrow dark cap."""
    P = SkiffPart("mast", hp, MAST_FOOT)
    axis, across, up = mast_frame()
    segs = 16 if hp else 8
    radius = MAST_APOTHEM / math.cos(math.pi / segs)
    foot, head = V(*MAST_FOOT), V(*MAST_HEAD)
    sections = [(foot.lerp(head, f), 1.0) for f in MAST_BANDS] + [(head + axis * MAST_CAP_LENGTH, MAST_CAP_SCALE)]
    rings = [ring_points(centre, (across, up), radius * scale, segs, math.pi / segs) for centre, scale in sections]
    caps = P.tube(rings, lambda i: MAST_REGIONS[i])
    P.drop_face_of(caps["start"])
    return P


def sail_outline():
    """Tack on the mast foot line, head on the mast top, clew aft along the deck."""
    return V(0.0, MAST_FOOT[1], SAIL_FOOT_Z), V(*SAIL_HEAD), V(0.0, SAIL_CLEW_Y, SAIL_FOOT_Z)


def sail(hp, variant):
    P = SkiffPart("sail", hp, MAST_FOOT)
    tack, head, clew = sail_outline()
    stub = variant == "stub"
    if stub:
        head = tack + V(0.0, 0.0, 0.07)
        clew = tack + V(0.0, -0.13, 0.0)
    slab_triangle(P, (tack, head, clew), 8 if hp else 4, 0.012 if stub else SAIL_BULGE, SLAB, (TEAM, TEAM), hem=hp and not stub)
    return P


def jib(hp, variant):
    """Sage cloth hung on the stay: luff on the stay from the mast head to the port float nose, clew by the mast."""
    head, tack = V(*STAY_START), V(*STAY_END)
    P = SkiffPart("jib", hp, tuple(head))
    holes = JIB_HOLES if variant == "holed" else ()
    slab_triangle(P, (tack, head, V(*JIB_CLEW)), 3, -0.02, SLAB, (SAGE, SAGE), holes=holes)
    return P


def ribbon_ring(centre, direction):
    """Four corners of the ribbon section: 0.15 wide across the stay, lying flat, and 0.04 thick."""
    across = direction.cross(V(0, 0, 1)).normalized()
    thick = across.cross(direction).normalized()
    half_wide, half_thick = STAY_RIBBON[1] / 2, STAY_RIBBON[0] / 2
    return [centre + across * sx * half_wide + thick * sz * half_thick for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def stay(hp, variant):
    """The luff ribbon of the jib: a sage canvas strap 0.15 wide face-on and 0.04 thick, lying flat, hanging in a shallow sag (deeper when slack)."""
    start, end = V(*STAY_START), V(*STAY_END)
    P = SkiffPart("stay", hp, tuple(start))
    sag = STAY_SAG[variant]
    path = [start.lerp(end, k / STAY_SEGMENTS) - V(0, 0, 4 * sag * k / STAY_SEGMENTS * (1 - k / STAY_SEGMENTS)) for k in range(STAY_SEGMENTS + 1)]
    rings = [ribbon_ring(point, (path[min(k + 1, STAY_SEGMENTS)] - path[max(k - 1, 0)]).normalized()) for k, point in enumerate(path)]
    P.tube(rings, lambda i: SAGE)
    P.triangulate()
    return P
