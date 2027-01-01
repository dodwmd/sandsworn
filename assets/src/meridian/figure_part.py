"""Box helpers and pose helpers shared by the infantry geometry modules.

`pose_parts` applies the cumulative damage table through the node tree: a part takes its parent's transform on top of
its own rotation about its rest pivot. A BPart's pivot, markers and orientation follow every transform.
"""

import math

import bmesh
from mathutils import Matrix, Vector

from harvester_geo import V, box_pts, rect_pts


def without(part, faces, keys):
    """Delete the faces named by `keys` (hidden contact faces) and return the remaining named faces."""
    doomed = [faces[key] for key in keys if key in faces and faces[key].is_valid]
    bmesh.ops.delete(part.bm, geom=doomed, context="FACES_ONLY")
    return {key: face for key, face in faces.items() if key not in keys}


def box(part, x0, x1, y0, y1, z0, z1, region, drop=(), **kwargs):
    return without(part, part.hexa(box_pts(x0, x1, y0, y1, z0, z1), region, **kwargs), drop)


def taper(part, lower, z0, upper, z1, region, drop=(), **kwargs):
    return without(part, part.hexa(rect_pts(lower, z0, upper, z1), region, **kwargs), drop)


def extrude(part, near, far, region_of, team_of=lambda index: False):
    """Join two matching closed rings of points: edge i of the ring takes region_of(i). Returns the near and far caps."""
    near_verts = [part.bm.verts.new(p) for p in near]
    far_verts = [part.bm.verts.new(p) for p in far]
    count = len(near)
    for i in range(count):
        j = (i + 1) % count
        part.face([near_verts[i], far_verts[i], far_verts[j], near_verts[j]], region_of(i), team_of(i))
    caps = part.face(near_verts[::-1], region_of(0)), part.face(far_verts, region_of(0))
    bmesh.ops.recalc_face_normals(part.bm, faces=list(part.bm.faces))
    return caps


def prism(part, profile, x0, x1, region_of, team_of=lambda index: False):
    """Extrude a closed (y, z) profile along X. Edge i runs profile[i] to profile[i + 1]; its face takes region_of(i)."""
    return extrude(part, [V(x0, y, z) for y, z in profile], [V(x1, y, z) for y, z in profile], region_of, team_of)


def slab(part, profile, y0, y1, region):
    """Extrude a closed (x, z) profile along Y (a front-facing outline such as a chipped plate)."""
    return extrude(part, [V(x, y0, z) for x, z in profile], [V(x, y1, z) for x, z in profile], lambda i: region)


def rotation_about(pivot, degrees):
    rx, ry, rz = (math.radians(a) for a in degrees)
    spin = Matrix.Rotation(rz, 4, "Z") @ Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rx, 4, "X")
    return Matrix.Translation(pivot) @ spin @ Matrix.Translation(-pivot)


def local_pose(part, entry):
    rx, ry, rz, shift = entry
    return Matrix.Translation(Vector(shift)) @ rotation_about(part.pivot.copy(), (rx, ry, rz))


def parent_first(names, parent):
    ordered = []
    for name in names:
        chain = []
        while name is not None and name not in ordered:
            chain.append(name)
            name = parent[name]
        ordered.extend(reversed(chain))
    return ordered


def entry_at(table, wear):
    """The table's cumulative value at `wear` (the latest listed state not later than it)."""
    best = (0, 0, 0, (0.0, 0.0, 0.0))
    for state in (100, 60, 25, 0):
        if state in table:
            best = table[state]
        if state == wear:
            break
    return best


def pose_parts(parts, model, wear):
    """Apply each part's damage on top of its parent's pose. Every pivot is read at rest before anything moves."""
    by_name = {part.name: part for part in parts}
    rest = {name: local_pose(part, entry_at(model["damage"].get(name, {}), wear)) for name, part in by_name.items()}
    world = {}
    for name in parent_first(list(by_name), model["parent"]):
        owner = model["parent"][name]
        world[name] = rest[name] if owner is None else world[owner] @ rest[name]
    for name, part in by_name.items():
        part.transform(world[name])


def settle_on_ground(parts):
    """Lower or raise every part together until the lowest vertex touches z 0."""
    lowest = min(v.co.z for part in parts for v in part.bm.verts)
    for part in parts:
        part.shift(V(0.0, 0.0, -lowest))
    return lowest
