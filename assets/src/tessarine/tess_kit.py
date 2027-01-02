"""Tessarine geometry kit on top of harvester_geo.Part: round tubes, solids of revolution and closed cloth slabs.

Chapter 11 section 2: every cloth is a closed thin slab (outer sheet, inner sheet, rim) of at least 0.04 tile, bowed by T3,
with holes cut as that wear state's own geometry. Low and high poly share the analytic surface; the high poly subdivides the
grid and adds hem tape and seam relief. Hidden faces (undersides, inner faces against a frame) take a separate region so the
model entry can map them to one shared texel patch.
"""

import math
from typing import Callable, NamedTuple, Optional

import bmesh
from mathutils import Vector

import tess_palette as pal
from harvester_geo import IRON, ORE, SCORCH, STEEL, TEAM, V
from structure_kit import StructPart

assert (pal.SPAR, pal.SCORCH, pal.TEAM, pal.STEEL, pal.ORE) == (IRON, SCORCH, TEAM, STEEL, ORE)

HP_SUB = 6
NORMAL_STEP = 1e-3
CLOTH_THICKNESS = 0.045
TAPE_WIDTH, TAPE_HEIGHT, SALT_HEM = 0.05, 0.004, 0.03
SEAM_PITCH, SEAM_WIDTH, SEAM_DEPTH = 0.25, 0.016, 0.003


class Cloth(NamedTuple):
    """One closed slab: `surface(u, v)` is the outer skin, `outward(u, v)` a direction that points to the visible side."""

    surface: Callable
    cells: tuple
    region: int
    outward: Callable
    team: bool = False
    inner_visible: bool = False
    keep: Optional[Callable] = None
    span: tuple = (1.0, 1.0)
    team_cells: Optional[Callable] = None
    rim_region: Optional[int] = None
    relief: Optional[Callable] = None
    inner_region: Optional[int] = None
    border_tape: bool = True


def smooth_step(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3 - 2 * t)


def cloth_relief(span):
    """Hem tape along the border and seam grooves every SEAM_PITCH tile, as heights along the skin normal (high poly only)."""

    def relief(u, v):
        edge = min(u * span[0], (1 - u) * span[0], v * span[1], (1 - v) * span[1])
        height = TAPE_HEIGHT * (1 - smooth_step(TAPE_WIDTH, TAPE_WIDTH + 0.02, edge))
        for along, length in ((u, span[0]), (v, span[1])):
            offset = abs((along * length + SEAM_PITCH / 2) % SEAM_PITCH - SEAM_PITCH / 2)
            height -= SEAM_DEPTH * (1 - smooth_step(SEAM_WIDTH / 2, SEAM_WIDTH, offset))
        return height

    return relief


class SlabBuilder:
    def __init__(self, part, spec):
        self.part, self.spec = part, spec
        self.sub = HP_SUB if part.hp else 1
        self.nu, self.nv = spec.cells[0] * self.sub, spec.cells[1] * self.sub
        self.relief = (spec.relief or cloth_relief(spec.span)) if part.hp else None
        self.verts = {}
        self.rim_region = spec.region if spec.rim_region is None else spec.rim_region

    def hidden_region(self, team):
        """Region of an inner face: the spec's own when it names one, else the hidden patch (TEAM cells keep their team flag)."""
        if self.spec.inner_region is not None:
            return self.spec.inner_region
        return pal.HIDDEN_TEAM if team else pal.HIDDEN

    def kept(self, i, j):
        if not (0 <= i < self.nu and 0 <= j < self.nv):
            return False
        return self.spec.keep is None or self.spec.keep(i // self.sub, j // self.sub)

    def normal_at(self, u, v):
        surface, step = self.spec.surface, NORMAL_STEP
        along_u = surface(u + step, v) - surface(u - step, v)
        along_v = surface(u, v + step) - surface(u, v - step)
        normal = along_u.cross(along_v).normalized()
        return normal if normal.dot(self.spec.outward(u, v)) >= 0 else -normal

    def corner(self, i, j):
        if (i, j) not in self.verts:
            u, v = i / self.nu, j / self.nv
            base, normal = self.spec.surface(u, v), self.normal_at(u, v)
            lift = self.relief(u, v) if self.relief else 0.0
            bm = self.part.bm
            self.verts[(i, j)] = (bm.verts.new(base + normal * lift), bm.verts.new(base - normal * CLOTH_THICKNESS))
        return self.verts[(i, j)]

    def quad(self, corners, expected, region):
        a, b, c = (v.co for v in corners[:3])
        ordered = corners if (b - a).cross(c - a).dot(expected) >= 0 else corners[::-1]
        return self.part.face(ordered, region, region in (pal.TEAM, pal.HIDDEN_TEAM))

    def is_team(self, i, j):
        spec = self.spec
        return spec.team and (spec.team_cells is None or spec.team_cells(i // self.sub, j // self.sub))

    def build(self):
        spec = self.spec
        for j in range(self.nv):
            for i in range(self.nu):
                if not self.kept(i, j):
                    continue
                team = self.is_team(i, j)
                outer_region = pal.TEAM if team else spec.region
                inner_region = outer_region if spec.inner_visible else self.hidden_region(team)
                self.cell(i, j, self.hem_region(i, j, outer_region), inner_region)

    def hem_region(self, i, j, region):
        """High poly only: the outer skin along the free border and along a canvas/TEAM seam is salt seam tape on canvas and sage cloth."""
        spec = self.spec
        if not self.part.hp or region == pal.TEAM or spec.region not in (pal.CANVAS, pal.SAGE):
            return region
        u, v = (i + 0.5) / self.nu, (j + 0.5) / self.nv
        edge = min(u * spec.span[0], (1 - u) * spec.span[0], v * spec.span[1], (1 - v) * spec.span[1])
        taped = self.spec.border_tape and edge < SALT_HEM
        return pal.SALT if taped or self.beside_team(i, j) else region

    def beside_team(self, i, j):
        """True when a neighbouring cell of another low-poly cell is TEAM: this cell is the canvas side of the seam."""
        own = (i // self.sub, j // self.sub)
        neighbours = ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1))
        return any((a // self.sub, b // self.sub) != own and self.kept(a, b) and self.is_team(a, b) for a, b in neighbours)

    def cell(self, i, j, outer_region, inner_region):
        ring = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
        outer = [self.corner(*k)[0] for k in ring]
        inner = [self.corner(*k)[1] for k in ring]
        centre = sum((v.co for v in outer), Vector()) / 4
        normal = self.normal_at((i + 0.5) / self.nu, (j + 0.5) / self.nv)
        self.quad(outer, normal, outer_region)
        self.quad(inner, -normal, inner_region)
        neighbours = ((i, j - 1), (i + 1, j), (i, j + 1), (i - 1, j))
        for side, neighbour in enumerate(neighbours):
            if not self.kept(*neighbour):
                a, b = side, (side + 1) % 4
                middle = (outer[a].co + outer[b].co) / 2
                self.quad([outer[a], outer[b], inner[b], inner[a]], middle - centre, self.rim_region)


class TPart(StructPart):
    """A part whose pivot and markers follow every transform, with tubes, revolved solids and cloth."""

    def tube(self, a, b, radius, region, segs=8, caps=(True, True)):
        a, b = Vector(a), Vector(b)
        basis = (b - a).normalized().to_track_quat("Z", "Y").to_matrix()
        rings = [[self.bm.verts.new(p + basis @ V(radius * math.cos(t * 2 * math.pi / segs), radius * math.sin(t * 2 * math.pi / segs), 0)) for t in range(segs)] for p in (a, b)]
        for i in range(segs):
            j = (i + 1) % segs
            self.face([rings[0][i], rings[0][j], rings[1][j], rings[1][i]], region)
        if caps[0]:
            self.face(rings[0][::-1], region)
        if caps[1]:
            self.face(rings[1], region)

    def polytube(self, points, radius, region, segs=8, end_caps=(True, True)):
        """A bent tube: consecutive runs share one mitre ring at each joint, so the surface is closed without caps inside."""
        points = [Vector(p) for p in points]
        if len(points) == 2:
            return self.tube(points[0], points[1], radius, region, segs, end_caps)
        directions = [(b - a).normalized() for a, b in zip(points, points[1:])]
        side = directions[0].cross(directions[1]).normalized()
        rings = [self.ring(points[0], directions[0], side, radius, segs)]
        for k in range(1, len(points) - 1):
            bisector = (directions[k - 1] + directions[k]).normalized()
            stretch = 1.0 / max(bisector.dot(directions[k]), 1e-3)
            rings.append(self.ring(points[k], bisector, side, radius, segs, stretch))
        rings.append(self.ring(points[-1], directions[-1], side, radius, segs))
        for a, b in zip(rings, rings[1:]):
            for i in range(segs):
                j = (i + 1) % segs
                self.face([a[i], a[j], b[j], b[i]], region)
        if end_caps[0]:
            self.face(rings[0][::-1], region)
        if end_caps[1]:
            self.face(rings[-1], region)

    def ring(self, centre, axis, side, radius, segs, stretch=1.0):
        """Ring of `segs` points around `axis`; `side` is the bend-plane normal, the other radius is stretched for a mitre."""
        across = axis.cross(side).normalized()
        return [self.bm.verts.new(centre + side * radius * math.cos(t * 2 * math.pi / segs) + across * radius * stretch * math.sin(t * 2 * math.pi / segs)) for t in range(segs)]

    def revolve_x(self, profile, centre, steps, region_of):
        """Closed solid of revolution about the X axis through `centre`, one ring vertex straight down so it stands on the ground; profile is (x, radius) pairs, both ends capped."""
        cx, cy, cz = centre
        phase = (1.5 * math.pi) % (2 * math.pi / steps)
        angles = [phase + k * 2 * math.pi / steps for k in range(steps)]
        rings = [[self.bm.verts.new((cx + x, cy + r * math.cos(a), cz + r * math.sin(a))) for a in angles] for x, r in profile]
        faces = []
        for a, b, pa, pb in zip(rings, rings[1:], profile, profile[1:]):
            region = region_of(pa, pb)
            for k in range(steps):
                k2 = (k + 1) % steps
                faces.append(self.face([a[k], a[k2], b[k2], b[k]], region))
        faces.append(self.face(rings[0], region_of(profile[0], profile[1])))
        faces.append(self.face(rings[-1][::-1], region_of(profile[-2], profile[-1])))
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)

    def cloth(self, spec):
        SlabBuilder(self, spec).build()

    def lashing(self, point, axis, radius, length=0.032):
        """A cord wrap around a tube (high poly relief only)."""
        if self.hp:
            axis = Vector(axis).normalized()
            self.tube(Vector(point) - axis * length / 2, Vector(point) + axis * length / 2, radius + 0.008, pal.CORD, 12, (False, False))


def bowed_patch(c00, c10, c01, c11, bow, up):
    """Bilinear patch through four corners; the middle of the u direction is pushed `bow` tiles along `up` (negative sags)."""
    c00, c10, c01, c11, up = (Vector(p) for p in (c00, c10, c01, c11, up))
    direction = up.normalized()

    def surface(u, v):
        return c00.lerp(c10, u).lerp(c01.lerp(c11, u), v) + direction * (bow * 4 * u * (1 - u))

    return surface, (lambda u, v: direction)


def rotated_box(points, origin, degrees):
    """Eight box corners turned about the X axis through `origin`."""
    origin = Vector(origin)
    c, s = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
    out = []
    for p in points:
        d = p - origin
        out.append(origin + V(d.x, d.y * c - d.z * s, d.y * s + d.z * c))
    return out
