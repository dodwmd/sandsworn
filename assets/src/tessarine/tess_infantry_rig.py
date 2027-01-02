"""Forward kinematics of the infantry clips on rest-pose triangle soups (numpy only).

A `Rig` holds the rest triangles of every part node in source axes (x width, y forward, z up), the node pivots, the node rest
rotations (only the fire node has one) and the parent table. `poses` applies the sidecar deltas of the walk frames and of the
fire pose: a node delta is a rotation about the node's own X axis through its pivot plus a translation in the node's axes, and
a child follows its parent.
"""

import math
from dataclasses import dataclass

import numpy as np

from figure_check import to_source

FIRE = "fire"
WALK_WEAR = (100, 60, 25)


@dataclass(frozen=True)
class Rig:
    triangles: dict
    team: dict
    pivots: dict
    rotations: dict
    parent: dict


def rig_from_glb(glb):
    parts = glb.parts()
    triangles = {name: glb.world_vertices(node)[glb.triangles(node)] for name, node in parts.items()}
    team = {name: (glb.colours(node)[:, 0][glb.triangles(node)] > 0.5).all(axis=1) for name, node in parts.items()}
    pivots = {name: glb.origin(node) for name, node in parts.items()}
    rotations = {name: node_rotation(glb, node) for name, node in parts.items()}
    return Rig(triangles, team, pivots, rotations, {name: glb.model["parent"][name] for name in parts})


def node_rotation(glb, node):
    """The node's rest rotation in source axes (glTF columns mapped by to_source)."""
    gltf = glb.world[node][:3, :3]
    columns = np.array([to_source(gltf[:, i])[0] / np.linalg.norm(gltf[:, i]) for i in range(3)])
    return columns.T


def x_angle(quaternion):
    return 2 * math.atan2(quaternion[0], quaternion[3])


def about_pivot(rotation, pivot, shift):
    matrix = np.eye(4)
    matrix[:3, :3] = rotation
    matrix[:3, 3] = pivot - rotation @ pivot + shift
    return matrix


def x_rotation_matrix(angle):
    c, s = math.cos(angle), math.sin(angle)
    return np.array([[1.0, 0.0, 0.0], [0.0, c, -s], [0.0, s, c]])


def node_delta(rig, name, angle, shift):
    rest = rig.rotations[name]
    rotation = rest @ x_rotation_matrix(angle) @ rest.T
    return about_pivot(rotation, rig.pivots[name], rest @ shift)


def posed_matrices(rig, deltas):
    """World matrix of every part: its own delta after its parent's (roots first)."""
    world = {}

    def matrix_of(name):
        if name not in world:
            owner = rig.parent[name]
            own = deltas.get(name, np.eye(4))
            world[name] = own if owner is None or owner not in rig.triangles else matrix_of(owner) @ own
        return world[name]

    return {name: matrix_of(name) for name in rig.triangles}


def apply_matrix(matrix, triangles):
    flat = triangles.reshape(-1, 3)
    return (flat @ matrix[:3, :3].T + matrix[:3, 3]).reshape(triangles.shape)


def posed(rig, deltas):
    return {name: apply_matrix(matrix, rig.triangles[name]) for name, matrix in posed_matrices(rig, deltas).items()}


def walk_deltas(rig, document, frame):
    walk, prefix = document["walk"], document["node_prefix"]
    deltas = {}
    for name in [*rig.triangles, "hips"]:
        quaternion = walk["rotation"].get(prefix + name)
        translation = walk["translation"].get(prefix + name)
        if name not in rig.triangles or (quaternion is None and translation is None):
            continue
        angle = x_angle(quaternion[frame]) if quaternion else 0.0
        shift = to_source(np.array(translation[frame]))[0] if translation else np.zeros(3)
        deltas[name] = node_delta(rig, name, angle, shift)
    return deltas


def fire_deltas(rig, document):
    prefix = document["node_prefix"]
    return {
        name.removeprefix(prefix): node_delta(rig, name.removeprefix(prefix), 0.0, to_source(np.array(shift))[0])
        for name, shift in document["fire"]["translation"].items()
    }


def poses(rig, document, wear):
    """(label, soup) of the rest pose and, for the living states, the fire pose and each walk frame of the states that walk."""
    yield "rest", posed(rig, {})
    if wear == 0:
        return
    yield FIRE, posed(rig, fire_deltas(rig, document))
    if wear in WALK_WEAR:
        for frame in range(document["walk"]["frames"]):
            yield f"walk {frame}", posed(rig, walk_deltas(rig, document, frame))


def all_triangles(soup):
    return np.concatenate(list(soup.values()))


def rig_from_parts(parts, model):
    """A rig from Blender-built parts (each with .bm, .pivot and .orientation), for checks that run before an export."""
    triangles = {part.name: part_triangles(part) for part in parts}
    team = {part.name: part_team(part) for part in parts}
    pivots = {part.name: np.array(part.pivot[:]) for part in parts}
    rotations = {part.name: rest_orientation(part, model) for part in parts}
    return Rig(triangles, team, pivots, rotations, {part.name: model["parent"][part.name] for part in parts})


def part_triangles(part):
    tris = []
    for face in part.bm.faces:
        corners = [np.array(v.co[:]) for v in face.verts]
        tris += [[corners[0], corners[i], corners[i + 1]] for i in range(1, len(corners) - 1)]
    return np.array(tris)


def part_team(part):
    layer = part.bm.faces.layers.float["team"]
    return np.array([face[layer] > 0.5 for face in part.bm.faces for _ in range(len(face.verts) - 2)])


def rest_orientation(part, model):
    if part.name not in model.get("fire", ()):
        return np.eye(3)
    return np.array([list(row) for row in part.orientation.to_matrix()])

