"""Closed rock lumps (a UV sphere pushed into a faceted ellipsoid) for the shoulder, the foot stones and the chunks.

`lump_point` is the continuous surface, so the low poly and the high poly of a lump are the same form at two resolutions.
"""

import math
from dataclasses import dataclass

import bmesh
from mathutils import Vector

from boulder_shape import clamp_to_box, inside_mass, value_noise

GROUND_EPSILON = 1e-4
BURIED_DEPTH = 0.03


@dataclass(frozen=True)
class Lump:
    centre: tuple
    radii: tuple
    seed: float
    roughness: float = 0.25
    yaw: float = 0.0
    on_ground: bool = False
    size: tuple = (8, 5)


def lump_point(lump, azimuth, polar):
    bump = 1.0 + lump.roughness * (value_noise(azimuth / (2 * math.pi) * 4, polar * 1.5, lump.seed, 4) - 0.5) * 2.0
    local = Vector((
        lump.radii[0] * math.sin(polar) * math.cos(azimuth),
        lump.radii[1] * math.sin(polar) * math.sin(azimuth),
        lump.radii[2] * math.cos(polar),
    )) * bump
    x = local.x * math.cos(lump.yaw) - local.y * math.sin(lump.yaw)
    y = local.x * math.sin(lump.yaw) + local.y * math.cos(lump.yaw)
    cx, cy = clamp_to_box(lump.centre[0] + x, lump.centre[1] + y)
    z = lump.centre[2] + local.z
    return Vector((cx, cy, max(0.0, z) if lump.on_ground else z))


def add_lump(part, lump, segments, rings, region):
    """Append the closed lump and return its faces (outward normals)."""
    bm = part.bm
    azimuths = [2 * math.pi * k / segments for k in range(segments)]
    top = bm.verts.new(lump_point(lump, 0.0, 0.0))
    bottom = bm.verts.new(lump_point(lump, 0.0, math.pi))
    bands = [
        [bm.verts.new(lump_point(lump, az, math.pi * i / rings)) for az in azimuths] for i in range(1, rings)
    ]
    faces = []
    for k in range(segments):
        n = (k + 1) % segments
        faces.append(part.face([top, bands[0][n], bands[0][k]], region))
        faces.append(part.face([bottom, bands[-1][k], bands[-1][n]], region))
    for upper, lower in zip(bands, bands[1:]):
        for k in range(segments):
            n = (k + 1) % segments
            faces.append(part.face([upper[k], upper[n], lower[n], lower[k]], region))
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    return faces


def drop_hidden(part, faces, lump):
    """Delete faces whose corners all lie inside the standing mass and faces flat on the ground (hidden contact)."""
    buried = [f for f in faces if all(inside_mass(v.co, BURIED_DEPTH) for v in f.verts)]
    flat = [f for f in faces if lump.on_ground and all(v.co.z < GROUND_EPSILON for v in f.verts)]
    doomed = list(dict.fromkeys(buried + flat))
    bmesh.ops.delete(part.bm, geom=doomed, context="FACES")
