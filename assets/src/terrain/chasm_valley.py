"""Valley piece walls in the canonical frame (art bible 1b.2, 1b.5): open side south, missing diagonal north-east, crack side east.

The wall line stands 0.05 to 0.12 tile inside the tile and returns to exactly 0.1 at every tile edge it reaches, so a shoulder
(0.05 ground plus 0.05 lip) is the same on both tiles that share the edge. A mouth is a 0.5 opening centred on the edge.
"""

import math

from chasm_arms import CRACK_FLOOR
from chasm_noise import noise1, smoothstep
from chasm_shape import Chain

VALLEY_FLOOR = -0.5
SHOULDER = 0.1
SHOULDER_EDGE = 0.5 - SHOULDER
NEAR_EDGE = 0.15
MOUTH_HALF = 0.25
RAMP_LENGTH = 0.05
WRAP_ANGLES = 5
MOUTH_PARAMETERS = (0.3, 0.46, 0.62, 0.79, 0.92)


def shoulder_depth(seed, distance_from_end):
    """Distance of the wall line from the tile boundary: 0.1 at the end of the run, wobbling within 0.05 to 0.12 inside."""
    return SHOULDER + smoothstep(0.0, NEAR_EDGE, distance_from_end) * (-0.05 + 0.07 * noise1(seed, distance_from_end * 4.0))


def south_wall(seed, xs, lift_to_mouth=False):
    """Wall along the south side, walked west to east so the opening is on the left."""
    points = []
    for x in xs:
        y = -0.5 + shoulder_depth(seed, 0.5 - abs(x))
        z = VALLEY_FLOOR
        if lift_to_mouth:
            blend = smoothstep(0.0, 0.5, x)
            y = y * (1.0 - blend) + -MOUTH_HALF * blend
            z = VALLEY_FLOOR + (CRACK_FLOOR - VALLEY_FLOOR) * smoothstep(0.5 - RAMP_LENGTH - 1e-6, 0.5, x)
        points.append((x, y, z))
    return points


def wrap_around_corner(seed, corner, steps):
    """Concave wall round a ground corner of the tile, from the clockwise edge point to the counter-clockwise one."""
    cx, cy = corner
    sx, sy = -math.copysign(1.0, cx), -math.copysign(1.0, cy)
    points = []
    for index in range(steps + 1):
        fraction = index / steps
        radius = SHOULDER + math.sin(math.pi * fraction) * (-0.01 + 0.025 * noise1(seed, 1.7 + fraction))
        angle = math.pi / 2.0 * fraction
        points.append((cx + sx * radius * math.sin(angle), cy + sy * radius * math.cos(angle), VALLEY_FLOOR))
    return points


def north_east_wrap(seed, steps=WRAP_ANGLES):
    """Chain round the north-east corner, from the east edge point to the north edge point."""
    return Chain(wrap_around_corner(seed, (0.5, 0.5), steps))


def mouth_fillet(seed, upper):
    """From a mouth edge point round a ground corner patch to the shoulder point on the next edge.

    The upper fillet runs from (0.5, 0.25) to (0.4, 0.5); the lower is its mirror, run the other way.
    """
    jitter = 0.012 * (noise1(seed, 3.1) - 0.5)
    first, second = (0.5, MOUTH_HALF), (0.5 - SHOULDER, 0.5)
    controls = ((0.43, MOUTH_HALF), (SHOULDER_EDGE + jitter, 0.31))
    curve = [(*first, CRACK_FLOOR)]
    for t in MOUTH_PARAMETERS:
        weights = ((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t**3)
        x, y = (sum(w * p[i] for w, p in zip(weights, (first, *controls, second), strict=True)) for i in range(2))
        curve.append((x, y, VALLEY_FLOOR))
    curve.append((*second, VALLEY_FLOOR))
    if upper:
        return Chain(curve)
    return Chain([(x, -y, z) for x, y, z in reversed(curve)])


def crack_mouth_chains(seed):
    return [mouth_fillet(seed, upper=False), mouth_fillet(seed + 1, upper=True)]


def outer_corner_chain(seed):
    """Outer corner: from the north edge down the west wall, round the convex corner, east along the south wall."""
    radius, centre = 0.15, -0.25
    west = [
        (-0.5 + shoulder_depth(seed, min(0.5 - y, y - centre)), y, VALLEY_FLOOR) for y in (0.5, 0.25, 0.0, centre)
    ]
    arc = []
    for index in range(1, 4):
        angle = math.pi / 2.0 * index / 4.0
        arc.append((centre - radius * math.cos(angle), centre - radius * math.sin(angle), VALLEY_FLOOR))
    south = [
        (x, -0.5 + shoulder_depth(seed + 1, min(x - centre, 0.5 - x)), VALLEY_FLOOR) for x in (centre, 0.0, 0.25, 0.5)
    ]
    return Chain(west + arc + south)
