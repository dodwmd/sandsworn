"""Canonical element order for a finished part.

Several bmesh operators (inset, extrude, bevel) return faces in an order that depends on memory layout, so the
same build gives different face and loop orders in different runs. Rebuilding the part from its faces sorted by
geometry gives every process the same vertex, face and loop order.
"""

import bmesh

DECIMALS = 4
FLOAT_LAYERS = ("region", "team", "part")


def rounded(vector):
    return tuple(round(c, DECIMALS) + 0.0 for c in vector)


def corner_key(vert):
    return rounded(vert.co)


def face_key(face, layers):
    attributes = tuple(face[layer] for layer in layers)
    return (rounded(face.calc_center_median()), rounded(face.normal), len(face.verts), attributes,
            tuple(sorted(corner_key(v) for v in face.verts)))


def rotated_to_first_corner(verts):
    start = min(range(len(verts)), key=lambda i: corner_key(verts[i]))
    return verts[start:] + verts[:start]


def canonical_bmesh(bm):
    source_layers = [bm.faces.layers.float[name] for name in FLOAT_LAYERS]
    fresh = bmesh.new()
    target_layers = [fresh.faces.layers.float.new(name) for name in FLOAT_LAYERS]
    new_verts = {}
    for face in sorted(bm.faces, key=lambda f: face_key(f, source_layers)):
        corners = []
        for vert in rotated_to_first_corner(list(face.verts)):
            if vert not in new_verts:
                new_verts[vert] = fresh.verts.new(vert.co)
            corners.append(new_verts[vert])
        made = fresh.faces.new(corners)
        made.smooth = face.smooth
        for target, source in zip(target_layers, source_layers):
            made[target] = face[source]
    for edge in bm.edges:
        a, b = (new_verts.get(v) for v in edge.verts)
        match = fresh.edges.get((a, b)) if a and b else None
        if match is not None:
            match.smooth = edge.smooth
    fresh.verts.ensure_lookup_table()
    return fresh
