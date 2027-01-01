"""Pose and face-dropping rules shared by structures (geometry helpers over a damage state dict).

A part is settled when it is present and has no hinge or shift of its own. A child rides its parent rigidly, so the parent's
motion never opens a gap between them and the parent is not a neighbour for contact faces. `resting` is the one
face-dropping rule: a moved part keeps every face, and a face is dropped only while the part itself is settled and every
part that hides it is settled or is a moved part that rests on it. State key `rests` is {mover: supports}: the support is
built to the mover's pose (a wall top stepped down under a sagged roof), so that contact is designed, and the mover's faces
are never dropped. Key `hinges_on` is {mover: neighbours}: the mover turns about an edge it shares with the neighbour, so
the wedge that opens between them is the damage itself. Both kinds of pair are designed contacts for the clearance check.
"""

from mathutils import Matrix

import structure_kit as kit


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


def is_designed_pair(state, own, other):
    """True when one of the two is a moved part that rests on, or hinges on, the other."""
    return any(
        {own, other} == {mover, partner}
        for key in ("rests", "hinges_on") for mover, partners in state.get(key, {}).items() for partner in partners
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
