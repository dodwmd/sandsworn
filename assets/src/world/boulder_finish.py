"""Shading and element order of a finished boulder part.

An edge is sharp when its faces meet above the threshold (50 degrees on the game mesh, 30 on the bake source, the rule
of the other models) or when the region changes across it, so a fracture wall never blends its normal into the rock
beside it. The game mesh is then rebuilt in canonical element order (harvester_canon.py); the bake source only needs
its part index.
"""

import math

from harvester_canon import canonical_bmesh

LOW_SHARP_DEGREES, HIGH_SHARP_DEGREES = 50.0, 30.0


def edge_is_smooth(edge, part, threshold):
    if len(edge.link_faces) != 2:
        return False
    first, second = edge.link_faces
    if first[part.reg] != second[part.reg]:
        return False
    return edge.calc_face_angle(0.0) < math.radians(threshold)


def finish(part, index):
    for face in part.bm.faces:
        face[part.partid] = float(index)
        face.smooth = True
    threshold = HIGH_SHARP_DEGREES if part.hp else LOW_SHARP_DEGREES
    for edge in part.bm.edges:
        edge.smooth = edge_is_smooth(edge, part, threshold)
    if part.hp:
        return
    part.bm = canonical_bmesh(part.bm)
    part.reg, part.team, part.partid = (part.bm.faces.layers.float[name] for name in ("region", "team", "part"))
