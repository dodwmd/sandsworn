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
CAP_TOP_Z = 1.00
TILT = -0.09
AMPLITUDE = 0.2
SQUARENESS = 2.6
WEDGE = 0.30
PROFILE = (
    (0.00, 0.38), (0.15, 0.34), (0.30, 0.40), (0.44, 0.47), (0.58, 0.52), (0.72, 0.53),
    (0.82, 0.53), (0.90, 0.47), (0.96, 0.38), (1.00, 0.29),
)
LOBES = ((2, 0.07, 0.6, 1.3), (3, 0.05, 2.1, -1.7))
FRACTURE_PLANES = (
    (205.0, 0.44, 0.55, 1.02),
    (335.0, 0.45, 0.55, 1.02),
    (268.0, 0.36, 0.30, 0.70),
    (35.0, 0.37, 0.34, 0.78),
    (150.0, 0.38, 0.22, 0.62),
    (300.0, 0.32, 0.02, 0.30),
)
PLANE_SOFTNESS = 0.12
PEDESTAL_LEVELS = (0.00, 0.15, 0.30)
BODY_LEVELS = (0.30, 0.44, 0.58, 0.72)
CAP_LEVELS = (0.72, 0.82, 0.90, 0.96, 1.00)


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


def wedge(theta, z):
    """The west face leans in as it rises: a blunt wedge that is widest at its foot."""
    lean = fade(max(0.0, min(1.0, (z - 0.15) / 0.55))) * (1.0 - fade(max(0.0, min(1.0, (z - 0.74) / 0.14))))
    return -WEDGE * 0.5 * (1.0 - math.cos(theta)) * lean


def lobes(theta, z):
    """Low-order bulges whose phase turns with height, so the mass is not the same shape at every level."""
    body = fade(max(0.0, min(1.0, (z - 0.2) / 0.3)))
    return body * sum(size * math.cos(order * theta + phase + twist * z) for order, size, phase, twist in LOBES)


def plane_limit(theta, z):
    """Radius allowed by the fracture planes that cut the mass at this height: a flat face seen from its normal."""
    limit = 10.0
    for direction, distance, low, high in FRACTURE_PLANES:
        facing = math.cos(theta - math.radians(direction))
        window = fade(max(0.0, min(1.0, (z - low) / PLANE_SOFTNESS))) * (1.0 - fade(max(0.0, min(1.0, (z - high) / PLANE_SOFTNESS))))
        if facing > 0.15 and window > 0.0:
            limit = min(limit, lerp(10.0, distance / facing, window))
    return limit


def mass_radius(theta, z):
    raw = profile_radius(z) * section(theta) * (1.0 + AMPLITUDE * (grain(theta, z) - 0.4) + wedge(theta, z) + lobes(theta, z))
    return min(raw, plane_limit(theta, z))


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
