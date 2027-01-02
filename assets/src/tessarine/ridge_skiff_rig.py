"""The ridge skiff rig as one composition: a dark mast, heeled to starboard, carrying the tall TEAM sail, and a narrow stay.

One set of layout numbers places every piece: the mast foot amidships on the deck, the mast raked aft about 30 degrees, the
sail from a luff just aft of the mast, its head above the mast head, down to a clew near the stern, and the whole rig heeled toward starboard so the sail plane
leans up toward an overhead camera instead of standing as a sliver. The mast is a dark spar 0.15 across (the T1 member minimum)
so it does not read as a third pale tube; the stay is a 0.06 wide sage luff strip from the mast head to the port float nose. The
sail is the only large rig surface, and the launcher, the floats and the deck stay below it.
"""

import math

from ridge_skiff_part import CORD, SAGE, SPAR, TEAM, SkiffPart, V, ring_points, slab_triangle

HEEL = math.radians(22.0)
HEEL_AXIS_Z = 0.27
MAST_APOTHEM = 0.075
MAST_FOOT, MAST_HEAD = (0.0, 0.10, 0.20), (0.0, -0.04, 0.425)
MAST_CAP_LENGTH, MAST_CAP_SCALE = 0.03, 0.55
MAST_BANDS = (0.0, 0.12, 0.88, 1.0)
MAST_REGIONS = (SPAR, SPAR, SPAR, CORD)
SAIL_TACK_Y, SAIL_HEAD = 0.0, (0.0, -0.155, 0.50)
SAIL_FOOT_Z, SAIL_CLEW_Y = 0.27, -0.50
SAIL_BULGE = 0.052
SLAB = 0.04
STAY_START, STAY_END = MAST_HEAD, (-0.285, 0.28, 0.308)
STAY_STRIP = (0.04, 0.06)
STAY_SAG = {None: 0.0, "slack": 0.056}
STAY_SEGMENTS = 4
SLACK_PEAK_NORM = 256 / 27


def heeled(point):
    """The point turned about the line (x 0, z HEEL_AXIS_Z) along Y, toward +X at the top."""
    p = V(*point)
    dz = p.z - HEEL_AXIS_Z
    return V(p.x * math.cos(HEEL) + dz * math.sin(HEEL), p.y, HEEL_AXIS_Z - p.x * math.sin(HEEL) + dz * math.cos(HEEL))


def mast_frame():
    """Mast axis direction and the two unit vectors square to it (one across the hull, one in the plane of the axis)."""
    axis = (heeled(MAST_HEAD) - heeled(MAST_FOOT)).normalized()
    across = axis.cross(V(0, 0, 1)).normalized()
    return axis, across, axis.cross(across)


def mast(hp):
    """A raked dark spar 0.15 across, square to its axis, with a narrow cord cap."""
    P = SkiffPart("mast", hp, tuple(heeled(MAST_FOOT)))
    axis, across, up = mast_frame()
    segs = 16 if hp else 8
    radius = MAST_APOTHEM / math.cos(math.pi / segs)
    foot, head = heeled(MAST_FOOT), heeled(MAST_HEAD)
    sections = [(foot.lerp(head, f), 1.0) for f in MAST_BANDS] + [(head + axis * MAST_CAP_LENGTH, MAST_CAP_SCALE)]
    rings = [ring_points(centre, (across, up), radius * scale, segs, math.pi / segs) for centre, scale in sections]
    caps = P.tube(rings, lambda i: MAST_REGIONS[i])
    P.drop_face_of(caps["start"])
    return P


def sail_outline():
    """Tack on the mast foot line, head on the mast top, clew aft along the deck."""
    return V(0.0, SAIL_TACK_Y, SAIL_FOOT_Z), heeled(SAIL_HEAD), V(0.0, SAIL_CLEW_Y, SAIL_FOOT_Z)


def sail(hp, variant):
    P = SkiffPart("sail", hp, (0.0, SAIL_TACK_Y, SAIL_FOOT_Z))
    tack, head, clew = sail_outline()
    stub = variant == "stub"
    if stub:
        head = tack + V(0.0, 0.0, 0.07)
        clew = tack + V(0.0, -0.13, 0.0)
    slab_triangle(P, (tack, head, clew), 8 if hp else 4, 0.012 if stub else SAIL_BULGE, SLAB, (TEAM, TEAM), hem=hp and not stub)
    return P


def slack_profile(t):
    """Sag shape along the stay, deepest a quarter of the way down from the mast head and near zero at the float end."""
    return SLACK_PEAK_NORM * t * (1 - t) ** 3


def strip_ring(centre, direction):
    """Four corners of the strip section: 0.06 wide across the stay, lying flat, and 0.04 thick."""
    across = direction.cross(V(0, 0, 1)).normalized()
    thick = across.cross(direction).normalized()
    half_wide, half_thick = STAY_STRIP[1] / 2, STAY_STRIP[0] / 2
    return [centre + across * sx * half_wide + thick * sz * half_thick for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def stay(hp, variant):
    """The jib luff strip: a sage canvas strap 0.06 wide and 0.04 thick, lying flat, hanging in a shallow sag (deeper when slack)."""
    start, end = heeled(STAY_START), V(*STAY_END)
    P = SkiffPart("stay", hp, tuple(start))
    sag = STAY_SAG[variant]
    path = [start.lerp(end, k / STAY_SEGMENTS) - V(0, 0, sag * slack_profile(k / STAY_SEGMENTS)) for k in range(STAY_SEGMENTS + 1)]
    rings = [strip_ring(point, (path[min(k + 1, STAY_SEGMENTS)] - path[max(k - 1, 0)]).normalized()) for k, point in enumerate(path)]
    P.tube(rings, lambda i: SAGE)
    P.triangulate()
    return P
