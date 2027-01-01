"""Pose and face-dropping rules shared by structures (geometry helpers over a damage state dict).

A part is settled when it is present and has no hinge or shift of its own. A child rides its parent rigidly, so the parent's
motion never opens a gap between them and the parent is not a neighbour for contact faces. `resting` is the one
face-dropping rule: a moved part keeps every face, and a face is dropped only while the part itself is settled and every
part that hides it is settled or is a moved part that rests on it. State key `rests` is {mover: supports}: the support is
built to the mover's pose (a wall top stepped down under a sagged roof), so that contact is designed, and the mover's faces
are never dropped. Key `hinges_on` is {mover: neighbours}: the mover turns about an edge it shares with the neighbour, so
the wedge that opens between them is the damage itself. `is_hinge_wedge` is the only clearance exemption: a GAP finding between
those two parts on a face within HINGE_REACH of the hinge line; every contact and every other face of the pair is reported.
"""

from mathutils import Matrix, Vector

import structure_kit as kit

HINGE_REACH = 0.05


def is_gone(state, name):
    return name in state.get("gone", ())


def is_settled(state, name):
    return not is_gone(state, name) and name not in state.get("shift", {}) and not state.get("hinge", {}).get(name)


def rests_on(state, mover, support):
    return support in state.get("rests", {}).get(mover, ())


def hides(state, cover, part):
    return is_settled(state, cover) or rests_on(state, cover, part)


def resting(state, part, faces, *covers):
    return tuple(faces) if is_settled(state, part) and all(hides(state, cover, part) for cover in covers) else ()


def hinge_distance(part, axis, centre):
    """Distance from `centre` to the part's hinge line (through its pivot, along `axis`)."""
    offset, direction = Vector(centre) - Vector(part.pivot), Vector(axis)
    return (offset - direction * offset.dot(direction)).length


def is_hinge_wedge(state, parts, axis_of, finding):
    """True for a GAP `finding` (kind, own, other, centre) between a hinged part and its neighbour, at the hinge line."""
    kind, own, other, centre = finding
    return kind == "GAP" and any(
        {own, other} == {mover, partner} and mover in parts and hinge_distance(parts[mover], axis_of(mover), centre) <= HINGE_REACH
        for mover, partners in state.get("hinges_on", {}).items() for partner in partners
    )


def local_transform(part, state, axis_of):
    degrees = state.get("hinge", {}).get(part.name, 0.0)
    shift = state.get("shift", {}).get(part.name, (0.0, 0.0, 0.0))
    if not degrees and not any(shift):
        return Matrix.Identity(4)
    return kit.hinge_matrix(part.pivot, axis_of(part.name), degrees, shift)


def effective_transforms(parts, state, parent_of, axis_of):
    by_name = {part.name: part for part in parts}
    cache = {}

    def effective(name):
        if name not in cache:
            own = local_transform(by_name[name], state, axis_of)
            parent = parent_of.get(name)
            cache[name] = effective(parent) @ own if parent in by_name else own
        return cache[name]

    return {name: effective(name) for name in by_name}


def assemble(parts, state, node_parts, parent_of, axis_of):
    """Pose every part (node parts keep rest geometry and carry the pose as `node_matrix`), finish them, collect anchors."""
    by_name = {part.name: part for part in parts}
    for name, matrix in effective_transforms(parts, state, parent_of, axis_of).items():
        if name in node_parts:
            by_name[name].node_matrix = matrix
        else:
            by_name[name].transform(matrix)
    for index, part in enumerate(parts):
        part.finish(index)
    anchors = {}
    for part in parts:
        anchors.update(part.markers)
    if not state.get("smoke"):
        anchors = {name: pos for name, pos in anchors.items() if not name.startswith("smoke_")}
    return anchors


def node_transforms(parts):
    """World transform of every part whose damage is carried by its node (the mesh stays at rest around its pivot)."""
    return {part.name: part.node_matrix for part in parts if part.node_matrix is not None}
