"""Closed cloth solids for the Tessarine infantry: lofted octagon rings and bowed hung panels (T3, chapter 11 section 2).

Every piece is a closed slab (no zero-thickness sheet). A face pressed against the body is given the HIDDEN region, so
tess_infantry_uv maps it onto the shared texel patch; the edge walls are the hem tape (SALT).
"""

import math
from dataclasses import dataclass
from typing import Callable

import bmesh
from mathutils import Vector

from harvester_geo import V
from tess_infantry_palette import CANVAS, HIDDEN, SALT


@dataclass(frozen=True)
class PanelSpec:
    surface: Callable
    inward: Vector
    thickness: float
    us: tuple
    vs: tuple
    team_columns: tuple


OCTAGON = tuple(math.radians(22.5 + 45.0 * k) for k in range(8))
FLAT_FACE = math.cos(math.radians(22.5))


def octagon(hx, hy, z, lift=None):
    """Eight points around the axis, flat faces toward +-X and +-Y. `lift` gives each corner its own height offset."""
    lift = lift or (0.0,) * 8
    return [V(hx * math.cos(a) / FLAT_FACE, hy * math.sin(a) / FLAT_FACE, z + lift[k]) for k, a in enumerate(OCTAGON)]


def loft(part, rings, bands, closed=False):
    """Join matching rings with one (region, team) entry per band, close a solid with caps (or back to the first ring)."""
    verts = [[part.bm.verts.new(p) for p in ring] for ring in rings]
    faces = []
    for index, (region, team) in enumerate(bands):
        upper = verts[(index + 1) % len(verts)]
        faces += ring_faces(part, verts[index], upper, region, team)
    if not closed:
        faces.append(part.face(verts[0][::-1], HIDDEN))
        faces.append(part.face(verts[-1], HIDDEN))
    bmesh.ops.recalc_face_normals(part.bm, faces=faces)
    return faces


def ring_faces(part, lower, upper, region, team):
    count = len(lower)
    return [part.face([lower[k], lower[(k + 1) % count], upper[(k + 1) % count], upper[k]], region, team) for k in range(count)]


def surface_grid(part, us, vs, point):
    return [[part.bm.verts.new(point(u, v)) for u in us] for v in vs]


def hung_panel(part, spec):
    """A bowed closed slab: outer skin (CANVAS with a TEAM panel sewn into it), inner skin (HIDDEN), hem-tape walls (SALT).

    `spec.surface(u, v)` gives the outer point for u and v in 0..1, `spec.inward` is the unit direction the inner skin is
    offset along by `spec.thickness`; the columns in `spec.team_columns` are the TEAM panel, the rest is its hem border."""
    columns, rows = len(spec.us) - 1, len(spec.vs) - 1
    outer = surface_grid(part, spec.us, spec.vs, spec.surface)
    inner = surface_grid(part, spec.us, spec.vs, lambda u, v: spec.surface(u, v) + spec.inward * spec.thickness)
    faces = []
    for j in range(rows):
        for i in range(columns):
            quad = [(j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i)]
            team = i in spec.team_columns
            faces.append(part.face([outer[a][b] for a, b in quad], CANVAS, team))
            faces.append(part.face([inner[a][b] for a, b in quad[::-1]], HIDDEN))
    for (a0, b0), (a1, b1) in boundary_edges(columns, rows):
        faces.append(part.face([outer[a0][b0], outer[a1][b1], inner[a1][b1], inner[a0][b0]], SALT))
    bmesh.ops.recalc_face_normals(part.bm, faces=faces)
    return faces


def boundary_edges(columns, rows):
    path = [(0, i) for i in range(columns)] + [(j, columns) for j in range(rows)]
    path += [(rows, i) for i in range(columns, 0, -1)] + [(j, 0) for j in range(rows, 0, -1)]
    return [(path[k], path[(k + 1) % len(path)]) for k in range(len(path))]
