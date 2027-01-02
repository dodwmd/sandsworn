"""Node-transform checks of the Tessarine artillery GLBs: hinge pivots, offsets and anchors follow their parents in every state.

A hinge pivot (cradle, barrel, apron) must sit on its joint after its parent moved, carry the declared angle and lie on its geometry;
a part without a hinge keeps its rotation and moves only by the declared offset; an anchor rides with its host part.
"""

import numpy as np

import meridian_bulwark_tank_check as kit
import tess_artillery_states as states

PREFIX = states.PREFIX
HINGE_TOLERANCE = 0.01
ORIGIN_TOLERANCE = 0.002
PIVOT_ON_PART = 0.08
SURFACE_GRID = 8


def index_of(glb, name):
    return glb.named(name if name.startswith(("anchor_", "smoke_")) else PREFIX + name)


def has(glb, name):
    return glb.has(name if name.startswith(("anchor_", "smoke_")) else PREFIX + name)


def local_pose(glb, name):
    index = index_of(glb, name)
    parent = glb.parent.get(index)
    world = glb.model_matrix(index)
    return world if parent is None else np.linalg.inv(glb.model_matrix(parent)) @ world


def angle_about(matrix, axis):
    rotation = matrix[:3, :3]
    cosine = np.clip((np.trace(rotation) - 1) / 2, -1, 1)
    spin = np.array([rotation[2, 1] - rotation[1, 2], rotation[0, 2] - rotation[2, 0], rotation[1, 0] - rotation[0, 1]])
    signed = np.degrees(np.arctan2(np.linalg.norm(spin) / 2, cosine))
    return signed if spin @ np.asarray(axis) >= 0 else -signed


def distance_to_surface(glb, index, point):
    """Distance from `point` to the nearest of a grid of points sampled over every triangle of the node."""
    a, b, c = (t[:, None, :] for t in np.moveaxis(kit.world_triangles(glb, index), 1, 0))
    weights = np.array([(i / SURFACE_GRID, j / SURFACE_GRID) for i in range(SURFACE_GRID + 1) for j in range(SURFACE_GRID + 1 - i)])
    samples = a + (b - a) * weights[None, :, 0:1] + (c - a) * weights[None, :, 1:2]
    return float(np.linalg.norm(samples.reshape(-1, 3) - point, axis=1).min())


def carried_by_parent(glb, rest, index, rest_point):
    """Where a point of the rest pose goes when the node's parent moves as it does in this state."""
    parent = glb.parent.get(index)
    if parent is None:
        return rest_point
    moved = glb.model_matrix(parent) @ np.linalg.inv(rest.model_matrix(rest.named(glb.nodes[parent]["name"])))
    return moved[:3, :3] @ rest_point + moved[:3, 3]


def origin(glb, name):
    return glb.model_matrix(index_of(glb, name))[:3, 3]


def hinge_problems(glb, rest, wear):
    problems = []
    for name, (pivot, axis) in states.HINGES.items():
        if not has(glb, name):
            continue
        carried = carried_by_parent(glb, rest, index_of(glb, name), origin(rest, name))
        if np.linalg.norm(origin(glb, name) - carried) > ORIGIN_TOLERANCE:
            problems.append(f"{name} origin {np.round(origin(glb, name), 3)} not on its joint {np.round(carried, 3)}")
        if np.linalg.norm(origin(rest, name) - np.array(pivot)) > ORIGIN_TOLERANCE:
            problems.append(f"{name} rest origin {np.round(origin(rest, name), 3)} != pivot {pivot}")
        turned, declared = angle_about(local_pose(glb, name), axis), states.STATE[wear].get("hinge", {}).get(name, 0.0)
        if abs(turned - declared) > HINGE_TOLERANCE * max(1.0, abs(declared)):
            problems.append(f"{name} turns {turned:.2f} deg, state says {declared}")
        if distance_to_surface(rest, index_of(rest, name), np.array(pivot)) > PIVOT_ON_PART:
            problems.append(f"{name} pivot is not on its geometry")
    return problems


def follow_problems(glb, rest, wear):
    """Parts without a hinge keep their rotation and move by the declared offset only; their anchors ride with the host."""
    problems = []
    shifts = states.STATE[wear].get("shift", {})
    for name in states.PARENT:
        if not (has(glb, name) and has(rest, name)) or name in states.HINGES:
            continue
        expected = carried_by_parent(glb, rest, index_of(glb, name), origin(rest, name)) + np.array(shifts.get(name, (0.0, 0.0, 0.0)))
        turned = max(abs(angle_about(local_pose(glb, name), axis)) for axis in np.eye(3))
        if np.linalg.norm(origin(glb, name) - expected) > ORIGIN_TOLERANCE or turned > HINGE_TOLERANCE:
            problems.append(name)
    for name in states.ANCHORS:
        if glb.has(name) and rest.has(name):
            expected = carried_by_parent(glb, rest, glb.named(name), origin(rest, name))
            if np.linalg.norm(origin(glb, name) - expected) > ORIGIN_TOLERANCE:
                problems.append(name)
    return problems
