"""Ring shells of the standing boulder: pedestal, body and cap as open tubes that share their seam rings.

Every shell is built at a `Resolution`: the low poly uses the ring and angle counts of the game mesh, the high poly
splits each band and each angle step, so both sample `boulder_shape.surface`. Shells carry no faces where they touch
(a seam ring is shared, never closed), so no hidden contact face exists. A shell over part of the circle (a sector)
is closed by planar walls that meet on the axis.
"""

import math
from dataclasses import dataclass

from mathutils import Vector

from boulder_shape import HALF, TOP_Z, dome_point, surface

STEPS = 16
FULL = (0, STEPS)
ROCK, FRESH = 0, 1


@dataclass(frozen=True)
class Resolution:
    around: int
    bands: int
    dome: int


LOW = Resolution(1, 1, 1)
HIGH = Resolution(24, 18, 24)


def theta_of(index, res):
    return 2 * math.pi * index / (STEPS * res.around)


def split_levels(levels, res):
    out = []
    for lower, upper in zip(levels, levels[1:]):
        out += [lower + (upper - lower) * i / res.bands for i in range(res.bands)]
    return out + [levels[-1]]


def oriented(part, verts, away, region):
    """A face of `verts` whose normal points along `away` (flipped when it does not)."""
    a, b, c = (v.co for v in verts[:3])
    if (b - a).cross(c - a).dot(away) < 0:
        verts = verts[::-1]
    return part.face(verts, region)


def tangent(index, res):
    theta = theta_of(index, res)
    return Vector((-math.sin(theta), math.cos(theta), 0.0))


class Shell:
    """Rings of one part over the angle steps `span` (LP step indices), with an optional dome on top."""

    def __init__(self, part, levels, span, res, dome=False, half=HALF):
        self.part, self.res, self.dome, self.half = part, res, dome, half
        self.first, self.last = span[0] * res.around, span[1] * res.around
        self.count = STEPS * res.around
        self.full = self.last - self.first == self.count
        ids = range(self.first, self.last) if self.full else range(self.first, self.last + 1)
        self.ids = list(ids)
        self.levels = split_levels(levels, res)
        self.rings = [self.ring(lambda theta, z=z: surface(theta, z, half)) for z in self.levels]
        self.crown = None
        self.top_rings = []

    def ring(self, point_of):
        return {k % self.count: self.part.bm.verts.new(point_of(theta_of(k, self.res))) for k in self.ids}

    def columns(self):
        return range(self.first, self.last)

    def join(self, lower, upper, region):
        n = self.count
        for k in self.columns():
            a, b = k % n, (k + 1) % n
            self.part.face([lower[a], lower[b], upper[b], upper[a]], region)

    def close_sides(self, region=ROCK):
        for lower, upper in zip(self.rings, self.rings[1:]):
            self.join(lower, upper, region)
        if self.dome:
            self.close_dome(region)

    def close_dome(self, region):
        rings = [self.rings[-1]]
        for j in range(1, self.res.dome):
            t = j / self.res.dome
            rings.append(self.ring(lambda theta, t=t: dome_point(theta, t, self.half)))
        for lower, upper in zip(rings, rings[1:]):
            self.join(lower, upper, region)
        self.crown = self.part.bm.verts.new(Vector((0.0, 0.0, TOP_Z)))
        n = self.count
        for k in self.columns():
            a, b = k % n, (k + 1) % n
            self.part.face([rings[-1][a], rings[-1][b], self.crown], region)
        self.top_rings = rings

    def close_bottom(self, region=ROCK):
        """Downward floor over the lowest ring of a sector, closed on the axis."""
        ring = self.rings[0]
        axis = self.part.bm.verts.new(Vector((0.0, 0.0, ring[self.first % self.count].co.z)))
        n = self.count
        for k in self.columns():
            oriented(self.part, [ring[k % n], ring[(k + 1) % n], axis], Vector((0.0, 0.0, -1.0)), region)

    def outer_column(self, index):
        """Outer points of one angle step from the lowest ring up to the crown (dome rings included)."""
        k = index * self.res.around % self.count
        chain = [ring[k] for ring in self.rings]
        if self.dome:
            chain += [ring[k] for ring in self.top_rings[1:]]
            chain.append(self.crown)
        return chain

    def wall(self, index, toward, region=FRESH):
        """Planar wall on the radial plane of `index`, closed on the axis. `toward` is +1 or -1 along the tangent."""
        chain = self.outer_column(index)
        away = tangent(index * self.res.around, self.res) * toward
        low = self.part.bm.verts.new(Vector((0.0, 0.0, chain[0].co.z)))
        for a, b in zip(chain, chain[1:]):
            oriented(self.part, [low, a, b], away, region)
        if not self.dome:
            top = self.part.bm.verts.new(Vector((0.0, 0.0, chain[-1].co.z)))
            oriented(self.part, [low, chain[-1], top], away, region)


def complement(span):
    """The rest of the circle after removing `span`: from its end around to its start."""
    return (span[1], span[0] + STEPS)


def floor_fan(part, shell, span, region=FRESH):
    """Upward floor over a sector of the top ring of `shell`, closed on the axis (the bed of a removed chunk)."""
    ring = shell.rings[-1]
    centre = part.bm.verts.new(Vector((0.0, 0.0, ring[span[0] * shell.res.around % shell.count].co.z)))
    n = shell.count
    for k in range(span[0] * shell.res.around, span[1] * shell.res.around):
        oriented(part, [ring[k % n], ring[(k + 1) % n], centre], Vector((0.0, 0.0, 1.0)), region)

