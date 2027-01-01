"""Surface functions of the boulder (pure maths): one smooth shape shared by the low poly and the high poly.

The standing mass is a stack of rings. `surface(theta, z)` gives the point of the mass at angle theta (radians, 0 = east,
counter-clockwise from above) and nominal height z, so the game mesh and the bake source sample the same large forms.
Tiles, z up, +Y north; the camera looks from the south. The whole mass stays inside the 1 by 1 tile art box.
"""

import math

from mathutils import Vector

from harvester_geo import hsh

HALF = 0.49
TOP_Z = 1.10
CAP_TOP_Z = 1.06
TILT = 0.07
AMPLITUDE = 0.16
SQUARENESS = 3.4
WEDGE = 0.13
PROFILE = (
    (0.00, 0.39), (0.15, 0.353), (0.30, 0.38), (0.44, 0.41), (0.58, 0.44), (0.72, 0.45),
    (0.82, 0.52), (0.92, 0.51), (1.01, 0.45), (1.06, 0.37),
)
PEDESTAL_LEVELS = (0.00, 0.15, 0.30)
BODY_LEVELS = (0.30, 0.44, 0.58, 0.72)
CAP_LEVELS = (0.72, 0.82, 0.92, 1.01, 1.06)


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


def grain(theta, z, seed=1.0):
    u = theta / (2 * math.pi)
    return 0.7 * value_noise(u * 8, z * 5, seed, 8) + 0.3 * value_noise(u * 16, z * 11, seed + 3, 16)


def profile_radius(z):
    for (z0, r0), (z1, r1) in zip(PROFILE, PROFILE[1:]):
        if z <= z1:
            return lerp(r0, r1, (z - z0) / (z1 - z0))
    return PROFILE[-1][1]


def section(theta):
    c, s = abs(math.cos(theta)), abs(math.sin(theta))
    return (c**SQUARENESS + s**SQUARENESS) ** (-1.0 / SQUARENESS)


def waist(z):
    """0 at the foot and under the cap, 1 in the middle of the body: where the west side of the wedge falls away."""
    return fade(max(0.0, min(1.0, (z - 0.2) / 0.3))) * (1.0 - fade(max(0.0, min(1.0, (z - 0.55) / 0.27))))


def wedge(theta, z):
    return -WEDGE * 0.5 * (1.0 - math.cos(theta)) * waist(z)


def mass_radius(theta, z):
    return profile_radius(z) * section(theta) * (1.0 + AMPLITUDE * (grain(theta, z) - 0.4) + wedge(theta, z))


def tilted_z(theta, z):
    return z - TILT * math.sin(theta) * (z / TOP_Z) ** 2


def clamp_to_box(x, y, half=HALF):
    return max(-half, min(half, x)), max(-half, min(half, y))


def surface(theta, z, half=HALF):
    r = mass_radius(theta, z)
    x, y = clamp_to_box(r * math.cos(theta), r * math.sin(theta), half)
    return Vector((x, y, tilted_z(theta, z)))


def dome_point(theta, t, half=HALF):
    """Point on the cap top: t = 0 at the top ring, 1 at the crown (a gentle dome)."""
    rim = surface(theta, CAP_TOP_Z, half)
    arch = 1.0 - (1.0 - t) ** 2
    return Vector((lerp(rim.x, 0.0, t), lerp(rim.y, 0.0, t), lerp(rim.z, TOP_Z, arch)))


def inside_mass(point, depth):
    """True when the point lies at least `depth` inside the clamped mass (the low-poly facets sit about 0.01 inside)."""
    theta = math.atan2(point.y, point.x)
    limit = HALF - depth
    return abs(point.x) < limit and abs(point.y) < limit and math.hypot(point.x, point.y) < mass_radius(theta, point.z) - depth
