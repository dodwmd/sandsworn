"""Closed cloth solids for the Tessarine infantry: lofted rings and bowed hung panels (T3, chapter 11 section 2).

Every piece is a closed solid (no zero-thickness sheet, no open end). A face pressed against the body is given the HIDDEN
region, so tess_infantry_uv maps it onto the shared texel patch; the edge walls are hem piping (salt white stays under 3% of the surface).
"""

import math
from dataclasses import dataclass
from typing import Callable

import bmesh

from harvester_geo import V
from tess_infantry_palette import CANVAS, CORD, HIDDEN

OCTAGON = tuple(math.radians(22.5 + 45.0 * k) for k in range(8))
HEXAGON = tuple(math.radians(60.0 * k) for k in range(6))
FLAT_FACE = {8: math.cos(math.radians(22.5)), 6: math.cos(math.radians(30.0))}


@dataclass(frozen=True)
class PanelSpec:
    """A bowed slab between two surfaces of (u, v) in 0..1; the columns in `team_columns` (and, when `team_rows` is set, only its rows) are the TEAM panel, the rest is its border."""

    outer: Callable
    inner: Callable
    us: tuple
    vs: tuple
    team_columns: tuple
    cloth: int = CANVAS
    tape: int = CORD
    team_rows: tuple | None = None
    inner_region: int = HIDDEN


def ring(count, hx, hy, z, lift=None):
    """Points around the axis with flat faces toward the axes (octagon) or the front and back (hexagon). `lift` is a height per corner."""
    angles = OCTAGON if count == 8 else HEXAGON
    lift = lift or (0.0,) * count
    scale = 1.0 / FLAT_FACE[count]
    return [V(hx * math.cos(a) * scale, hy * math.sin(a) * scale, z + lift[k]) for k, a in enumerate(angles)]


def octagon(hx, hy, z, lift=None):
    return ring(8, hx, hy, z, lift)


def hexagon(hx, hy, z):
    return ring(6, hx, hy, z)


def ring_faces(part, lower, upper, region, team):
    """The quads between two rings. `team` is a flag for the whole band or the set of face indices that are TEAM."""
    count = len(lower)
    flag = (lambda k: k in team) if isinstance(team, (set, frozenset)) else (lambda k: team)
    return [part.face([lower[k], lower[(k + 1) % count], upper[(k + 1) % count], upper[k]], region, flag(k)) for k in range(count)]


def fan(part, verts, apex, region):
    """Triangles from a ring to a point above it, wound outward."""
    tip = part.bm.verts.new(apex)
    count = len(verts)
    return [part.face([verts[k], verts[(k + 1) % count], tip], region) for k in range(count)]


def loft(part, rings, bands, caps=(HIDDEN, HIDDEN), apex=None):
    """Join matching rings with one (region, team) entry per band (team: a flag, or the set of TEAM face indices) and close the solid: a cap under the first ring and a cap
    (or a fan to `apex`) over the last one. `caps` are the regions of those two ends."""
    verts = [[part.bm.verts.new(p) for p in ring_points] for ring_points in rings]
    faces = []
    for index, (region, team) in enumerate(bands):
        faces += ring_faces(part, verts[index], verts[index + 1], region, team)
    faces.append(part.face(verts[0][::-1], caps[0]))
    faces += fan(part, verts[-1], apex, caps[1]) if apex is not None else [part.face(verts[-1], caps[1])]
    bmesh.ops.recalc_face_normals(part.bm, faces=faces)
    return faces


def hide_faces(part, faces, indices, sides=8):
    """Give the faces at these positions around the ring (repeated every `sides`) the HIDDEN region: cloth that a pack or panel covers."""
    for position, face in enumerate(faces):
        if position % sides in indices:
            face[part.reg] = float(HIDDEN)


def surface_grid(part, us, vs, point):
    return [[part.bm.verts.new(point(u, v)) for u in us] for v in vs]


def hung_panel(part, spec):
    """A bowed closed slab: outer skin (cloth with a TEAM panel sewn into it), inner skin (HIDDEN unless `inner_region` names one that the camera sees), hem-tape walls."""
    columns, rows = len(spec.us) - 1, len(spec.vs) - 1
    outer = surface_grid(part, spec.us, spec.vs, spec.outer)
    inner = surface_grid(part, spec.us, spec.vs, spec.inner)
    faces = []
    for j in range(rows):
        for i in range(columns):
            quad = [(j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i)]
            faces.append(part.face([outer[a][b] for a, b in quad], spec.cloth, i in spec.team_columns and (spec.team_rows is None or j in spec.team_rows)))
            faces.append(part.face([inner[a][b] for a, b in quad[::-1]], spec.inner_region))
    for (a0, b0), (a1, b1) in boundary_edges(columns, rows):
        faces.append(part.face([outer[a0][b0], outer[a1][b1], inner[a1][b1], inner[a0][b0]], spec.tape))
    bmesh.ops.recalc_face_normals(part.bm, faces=faces)
    return faces


def boundary_edges(columns, rows):
    path = [(0, i) for i in range(columns)] + [(j, columns) for j in range(rows)]
    path += [(rows, i) for i in range(columns, 0, -1)] + [(j, 0) for j in range(rows, 0, -1)]
    return [(path[k], path[(k + 1) % len(path)]) for k in range(len(path))]
