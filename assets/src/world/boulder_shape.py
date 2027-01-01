"""Surface functions of the boulder (pure maths): one smooth shape shared by the low poly and the high poly.

The standing mass is a stack of rings. `surface(theta, z)` gives the point of the mass at angle theta (radians, 0 = east,
counter-clockwise from above) and nominal height z, so the game mesh and the bake source sample the same large forms.
Tiles, z up, +Y north; the camera looks from the south. The whole mass stays inside the 1 by 1 tile art box.
"""

import math
from typing import NamedTuple

from mathutils import Vector

from harvester_geo import hsh

HALF = 0.49
TOP_Z = 1.10
CAP_TOP_Z = 1.00
AMPLITUDE = 0.05
SOFTNESS = 40.0
MIN_RADIUS = 0.02
FOOT_RATIO, FOOT_HEIGHT = 0.90, 0.40
LEAN = (-0.12, 0.09)
LEAN_START = 0.30
LOBES = ((2, 0.03, 0.6, 1.3), (3, 0.025, 2.1, -1.7))
PEDESTAL_LEVELS = (0.00, 0.15, 0.30)
BODY_LEVELS = (0.30, 0.40, 0.50)
CAP_LEVELS = (0.50, 0.64, 0.78, 0.90, 1.00)


class Face(NamedTuple):
    """A planar face of the mass: its azimuth (degrees), its distance at the widest height, that height, and the
    slopes (distance lost per unit of height) below and above it."""

    azimuth: float
    reach: float
    widest: float
    below: float
    above: float


FACES = (
    Face(0.0, 0.46, 0.45, 0.30, 1.00),
    Face(45.0, 0.66, 0.62, 0.22, 1.20),
    Face(90.0, 0.51, 0.80, 0.30, 1.30),
    Face(140.0, 0.66, 0.90, 0.25, 1.50),
    Face(185.0, 0.50, 0.85, 0.40, 1.20),
    Face(230.0, 0.64, 0.62, 0.22, 1.00),
    Face(270.0, 0.52, 0.60, 0.20, 1.00),
    Face(315.0, 0.62, 0.50, 0.28, 1.20),
)


def lerp(a, b, t):
    return a + (b - a) * t


def fade(t):
    return t * t * (3.0 - 2.0 * t)


def value_noise(u, v, seed, period):
    """Smooth lattice noise in 0..1, periodic in u with `period` cells."""
    i, j = math.floor(u), math.floor(v)
    fu, fv = fade(u - i), fade(v - j)

    def corner(di, dj):
        return hsh((i + di) % period, j + dj, seed)

    low = lerp(corner(0, 0), corner(1, 0), fu)
    high = lerp(corner(0, 1), corner(1, 1), fu)
    return lerp(low, high, fv)


def smoothstep_between(z, low, high):
    return fade(max(0.0, min(1.0, (z - low) / (high - low))))


def spine(z):
    """Centre of the cross-section at height z: on the axis up to the pedestal, then leaning west and north."""
    t = max(0.0, (z - LEAN_START) / (TOP_Z - LEAN_START)) ** 1.5
    return LEAN[0] * t, LEAN[1] * t


def axis_point(z):
    cx, cy = spine(z)
    return Vector((cx, cy, z))


def face_support(face, z):
    """Distance of the face from the origin at height z: widest at `widest`, dropping on both sides."""
    return face.reach - face.below * max(0.0, face.widest - z) - face.above * max(0.0, z - face.widest)


def face_radius(face, theta, z):
    """Radius from the spine at which the ray at theta meets the face, or None when the ray runs away from it."""
    facing = math.cos(theta - math.radians(face.azimuth))
    if facing < 0.1:
        return None
    cx, cy = spine(z)
    offset = cx * math.cos(math.radians(face.azimuth)) + cy * math.sin(math.radians(face.azimuth))
    return max(face_support(face, z) - offset, 0.0) / facing


def binding_face(x, y, z):
    """(index of the face a point lies on, whether it is on the crown slope above the widest height)."""
    gaps = [x * math.cos(math.radians(f.azimuth)) + y * math.sin(math.radians(f.azimuth)) - face_support(f, z) for f in FACES]
    index = max(range(len(FACES)), key=gaps.__getitem__)
    return index, z > FACES[index].widest


def blended_minimum(radii):
    """Smooth minimum: exactly the nearest face far from an edge, a small rounding where two faces meet."""
    return sum(max(r, 1e-3) ** -SOFTNESS for r in radii) ** (-1.0 / SOFTNESS)


def grain(theta, z, seed=1.0):
    u = theta / (2 * math.pi)
    return 0.7 * value_noise(u * 8, z * 5, seed, 8) + 0.3 * value_noise(u * 16, z * 11, seed + 3, 16)


def lobes(theta, z):
    """Low-order bulges whose phase turns with height, so the mass is not the same shape at every level."""
    body = smoothstep_between(z, 0.2, 0.5)
    return body * sum(size * math.cos(order * theta + phase + twist * z) for order, size, phase, twist in LOBES)


def foot(z):
    return lerp(FOOT_RATIO, 1.0, smoothstep_between(z, 0.0, FOOT_HEIGHT))


def mass_radius(theta, z):
    radii = [r for r in (face_radius(face, theta, z) for face in FACES) if r is not None]
    rough = 1.0 + AMPLITUDE * (grain(theta, z) - 0.4) + lobes(theta, z)
    return max(blended_minimum(radii) * foot(z) * rough, MIN_RADIUS)


def clamp_to_box(x, y, half=HALF):
    return max(-half, min(half, x)), max(-half, min(half, y))


def surface(theta, z, half=HALF):
    r = mass_radius(theta, z)
    cx, cy = spine(z)
    x, y = clamp_to_box(cx + r * math.cos(theta), cy + r * math.sin(theta), half)
    return Vector((x, y, z))


def crown_point():
    return axis_point(TOP_Z)


def dome_point(theta, t, half=HALF):
    """Point on the crown: t = 0 at the top ring, 1 at the crown peak (straight facets up to the peak)."""
    rim, peak = surface(theta, CAP_TOP_Z, half), crown_point()
    return rim.lerp(peak, t)


def inside_mass(point, depth):
    """True when the point lies at least `depth` inside the clamped mass (the low-poly facets sit about 0.01 inside)."""
    cx, cy = spine(point.z)
    theta = math.atan2(point.y - cy, point.x - cx)
    limit = HALF - depth
    return abs(point.x) < limit and abs(point.y) < limit and math.hypot(point.x - cx, point.y - cy) < mass_radius(theta, point.z) - depth
