"""Closed solids for the Tessarine tank on a TPart: extruded outlines, revolved barrel, sleeve ring, soft bags.

Every solid is closed and outward facing, built from shared vertices, so the seal check never sees an inside. Round sections
use `phase` so two coaxial parts (barrel and sleeve) share the same polygon orientation.
"""

import math

import bmesh

INWARD_COS = 0.2


def ring_about_y(part, y, cx, cz, radius, steps, phase):
    return [part.bm.verts.new((cx + radius * math.cos(phase + k * 2 * math.pi / steps), y, cz + radius * math.sin(phase + k * 2 * math.pi / steps))) for k in range(steps)]


def seal(part, faces):
    bmesh.ops.recalc_face_normals(part.bm, faces=faces)


def extrude_x(part, outline, x0, x1, region_of):
    """Outline of (y, z) points extruded from x0 to x1; region_of(kind) is the region of "side", "start" or "end" faces."""
    bm = part.bm
    start = [bm.verts.new((x0, y, z)) for y, z in outline]
    end = [bm.verts.new((x1, y, z)) for y, z in outline]
    count = len(outline)
    faces = [part.face([start[i], start[(i + 1) % count], end[(i + 1) % count], end[i]], region_of("side")) for i in range(count)]
    faces.append(part.face(start[::-1], region_of("start")))
    faces.append(part.face(end, region_of("end")))
    seal(part, faces)


def prism_z(part, centre, radius, z0, z1, steps, region_of):
    """Regular polygon prism about the vertical axis through centre (x, y); a vertex points along +X."""
    bm = part.bm
    cx, cy = centre
    rims = [[bm.verts.new((cx + radius * math.cos(k * 2 * math.pi / steps), cy + radius * math.sin(k * 2 * math.pi / steps), z)) for k in range(steps)] for z in (z0, z1)]
    faces = [part.face([rims[0][k], rims[0][(k + 1) % steps], rims[1][(k + 1) % steps], rims[1][k]], region_of("side")) for k in range(steps)]
    faces.append(part.face(rims[0][::-1], region_of("bottom")))
    faces.append(part.face(rims[1], region_of("top")))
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


def faces_inward(k, steps, inward):
    """True when quad k of a ring looks toward the side `inward` (a unit X sign) of the bag."""
    return inward != 0 and inward * math.cos((k + 0.5) * 2 * math.pi / steps) > INWARD_COS


def bag(part, centre, half_size, profile, bands, caps, inward=0, facing=0, steps=8):
    """Soft stowage bag: an octagonal ellipse of half_size (x, y) swept up through `profile`, (height, scale) per ring.

    `bands` is the (region, team) of each band between two rings, `caps` the (bottom, top) regions of the flat end caps. A bag
    hung against a cloth gives the quads that face that cloth (side `inward`, a unit X sign) the untagged region `facing`: the
    bake would paint them with the cloth, so they never carry TEAM. A camera can see them, so they are never on the hidden patch."""
    bm = part.bm
    cx, cy, z0 = centre
    rings = [
        [bm.verts.new((cx + half_size[0] * scale * math.cos(k * 2 * math.pi / steps), cy + half_size[1] * scale * math.sin(k * 2 * math.pi / steps), z0 + height)) for k in range(steps)]
        for height, scale in profile
    ]
    faces = []
    for (lower, upper), (region, team) in zip(zip(rings, rings[1:]), bands):
        for k in range(steps):
            own = (facing, False) if faces_inward(k, steps, inward) else (region, team)
            faces.append(part.face([lower[k], lower[(k + 1) % steps], upper[(k + 1) % steps], upper[k]], *own))
    faces.append(part.face(rings[0][::-1], caps[0]))
    faces.append(part.face(rings[-1], caps[1]))
    seal(part, faces)
