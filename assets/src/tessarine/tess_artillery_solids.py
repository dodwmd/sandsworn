"""Closed solids for the Tessarine artillery on a TPart: extruded outlines and boxes, revolved barrel, sleeve ring.

Every solid is closed and outward facing, built from shared vertices, so the seal check never sees an inside. Round sections
use `phase` so two coaxial parts (barrel and sleeve) share the same polygon orientation.
"""

import math

import bmesh


def ring_about_y(part, y, cx, cz, radius, steps, phase):
    return [part.bm.verts.new((cx + radius * math.cos(phase + k * 2 * math.pi / steps), y, cz + radius * math.sin(phase + k * 2 * math.pi / steps))) for k in range(steps)]


def seal(part, faces):
    bmesh.ops.recalc_face_normals(part.bm, faces=faces)


def plain(region):
    """A region_of for solids whose faces all take one region."""
    return lambda kind, *edge: region


def extrude_x(part, outline, x0, x1, region_of):
    """Outline of (y, z) points extruded from x0 to x1; region_of(kind, *edge) is the region of "side" (with the outline edge's two
    points), "start" or "end" faces."""
    bm = part.bm
    start = [bm.verts.new((x0, y, z)) for y, z in outline]
    end = [bm.verts.new((x1, y, z)) for y, z in outline]
    count = len(outline)
    faces = [part.face([start[i], start[(i + 1) % count], end[(i + 1) % count], end[i]], region_of("side", outline[i], outline[(i + 1) % count])) for i in range(count)]
    faces.append(part.face(start[::-1], region_of("start")))
    faces.append(part.face(end, region_of("end")))
    seal(part, faces)


def lathe_y(part, profile, cx, cz, steps, region_of, phase=0.0):
    """Closed solid of revolution about the line parallel to Y through (cx, cz); profile is (y, radius) pairs, both ends capped."""
    rings = [ring_about_y(part, y, cx, cz, r, steps, phase) for y, r in profile]
    faces = []
    for a, b, pa, pb in zip(rings, rings[1:], profile, profile[1:]):
        region = region_of(pa, pb)
        faces += [part.face([a[k], a[(k + 1) % steps], b[(k + 1) % steps], b[k]], region) for k in range(steps)]
    faces.append(part.face(rings[0][::-1], region_of(profile[0], profile[1])))
    faces.append(part.face(rings[-1], region_of(profile[-2], profile[-1])))
    seal(part, faces)


def annulus_y(part, cx, cz, span, radii, steps, region, phase=0.0):
    """Ring of square section about the line parallel to Y: span is (y0, y1), radii (inner, outer)."""
    loops = {(y, r): ring_about_y(part, y, cx, cz, r, steps, phase) for y in span for r in radii}
    faces = []
    y0, y1 = span
    for r in radii:
        faces += [part.face([loops[(y0, r)][k], loops[(y0, r)][(k + 1) % steps], loops[(y1, r)][(k + 1) % steps], loops[(y1, r)][k]], region) for k in range(steps)]
    for y in span:
        inner, outer = loops[(y, radii[0])], loops[(y, radii[1])]
        faces += [part.face([inner[k], inner[(k + 1) % steps], outer[(k + 1) % steps], outer[k]], region) for k in range(steps)]
    seal(part, faces)


def box(part, x_span, y_span, z_span, region_of):
    """Axis-aligned box; region_of(kind, *edge) is the region of its "side", "start" and "end" faces."""
    (y0, y1), (z0, z1) = y_span, z_span
    extrude_x(part, [(y0, z0), (y1, z0), (y1, z1), (y0, z1)], x_span[0], x_span[1], region_of)
