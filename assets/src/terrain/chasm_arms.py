"""Crack arm walls and the curves that join them, in the canonical frame of the 15 chasm pieces (art bible 1b.2, 1b.5).

Sides are E, N, W, S (0..3). An arm of side k runs from the tile edge (opening 0.5 wide, centred) to the hub. Its half width
returns to 0.25 at the edge with zero slope, so any two arms that share an edge meet flush; inside the tile it wobbles by seed.
"""

from typing import NamedTuple

from chasm_noise import noise1, smoothstep
from chasm_shape import Chain

DIRECTIONS = ((1.0, 0.0), (0.0, 1.0), (-1.0, 0.0), (0.0, -1.0))
EDGE_HALF_WIDTH = 0.25
RAMP_DISTANCE = 0.2
TIP_DISTANCE = 0.44
TIP_STEPS = (0.0, 0.07, 0.15, 0.24, 0.33, TIP_DISTANCE)
CRACK_FLOOR = -0.8


class ArmSpec(NamedTuple):
    lowest: float = -0.05
    highest: float = 0.05
    inward: tuple = (0.0, 0.15)
    corner_points: int = 0


def normal_of(side):
    dx, dy = DIRECTIONS[side % 4]
    return -dy, dx


def place(side, along, across):
    dx, dy = DIRECTIONS[side % 4]
    nx, ny = normal_of(side)
    return along * dx + across * nx, along * dy + across * ny


def half_width(seed, distance, spec):
    """Half width of the opening at a distance from the tile edge; exactly 0.25 and flat at the edge."""
    wobble = spec.lowest + (spec.highest - spec.lowest) * noise1(seed, distance * 5.0 + seed % 7)
    return EDGE_HALF_WIDTH + smoothstep(0.0, RAMP_DISTANCE, distance) * wobble


def wall_point(side, sign, seed, distance, spec):
    return place(side, 0.5 - distance, sign * half_width(seed, distance, spec))


def quadratic(a, control, b, steps):
    points = []
    for index in range(1, steps + 1):
        t = index / (steps + 1)
        points.append(tuple((1 - t) ** 2 * a[i] + 2 * t * (1 - t) * control[i] + t * t * b[i] for i in range(2)))
    return points


def cubic(a, c1, c2, b, steps):
    points = []
    for index in range(1, steps + 1):
        t = index / (steps + 1)
        weights = ((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t**3)
        points.append(tuple(sum(w * p[i] for w, p in zip(weights, (a, c1, c2, b), strict=True)) for i in range(2)))
    return points


def corner_curve(side, other, a, b, widths, steps):
    """Points between the last inward wall point a and the first outward wall point b."""
    turn = (other - side) % 4
    upper, lower = widths
    if turn == 1:
        return quadratic(a, place(side, lower, upper), b, steps)
    if turn == 3:
        return quadratic(a, place(side, -lower, upper), b, steps)
    if turn == 0:
        far = a[0] - 0.5 * DIRECTIONS[side][0], a[1] - 0.5 * DIRECTIONS[side][1]
        c1 = (far[0], far[1])
        c2 = (b[0] - 0.5 * DIRECTIONS[side][0], b[1] - 0.5 * DIRECTIONS[side][1])
        return cubic(a, c1, c2, b, steps)
    return [tuple(a[i] + (b[i] - a[i]) * (index + 1) / (steps + 1) for i in range(2)) for index in range(steps)]


def arm_chain(side, other, seeds, spec):
    """The wall from the upper side of arm `side` to the lower side of arm `other`, opening on the left."""
    ins = [wall_point(side, 1.0, seeds[0], t, spec) for t in spec.inward]
    outs = [wall_point(other, -1.0, seeds[1], t, spec) for t in reversed(spec.inward)]
    hub = spec.inward[-1]
    widths = (half_width(seeds[0], hub, spec), half_width(seeds[1], hub, spec))
    curve = corner_curve(side, other, ins[-1], outs[0], widths, spec.corner_points)
    points = ins + curve + outs
    return Chain([(x, y, CRACK_FLOOR) for x, y in points])


def tip_half_width(distance):
    """Half width of a crack that narrows from the edge value to a hairline point, flat at the edge."""
    return EDGE_HALF_WIDTH * (1.0 - smoothstep(0.0, TIP_DISTANCE, distance)) ** 1.3


def tapered_chain(side):
    """The wall of a crack that runs in from the edge of `side` and ends in a point, opening on the left."""
    upper = [place(side, 0.5 - d, tip_half_width(d)) for d in TIP_STEPS]
    lower = [place(side, 0.5 - d, -tip_half_width(d)) for d in reversed(TIP_STEPS[:-1])]
    return Chain([(x, y, CRACK_FLOOR) for x, y in upper + lower])


def lens_loop(seed, count, radii):
    """A closed crack with a point at each end: the outline is a parabola arc on each side of the long axis."""
    half = count // 2
    along = [1.0 - 2.0 * index / half for index in range(half + 1)]
    wobble = [1.0 + 0.10 * (noise1(seed, index * 0.9) - 0.5) * 2.0 for index in range(half + 1)]
    upper = [(radii[0] * a, radii[1] * w * (1.0 - a * a), CRACK_FLOOR) for a, w in zip(along, wobble, strict=True)]
    lower = [(x, -y, CRACK_FLOOR) for x, y, _ in reversed(upper[1:-1])]
    return Chain(upper + lower, closed=True)
