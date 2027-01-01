"""Contact rules of the Tessarine harvester GLBs: nothing floats, wheels stand on the ground, moving parts do not cut through the frame.

Connectivity: in every state and beat pose each welded piece of every node must touch (gap at most CONTACT tile, or overlap) a
chain of pieces that reaches a piece on the ground (z 0), and every wheel's lowest point sits on the ground. Crossings: a triangle pair crosses when an edge passes through the
interior of the other. The beat sweeps pose a moving group about its hinge and count crossings against every static part.
"""

import numpy as np

import meridian_bulwark_tank_check as kit
import tess_harvester_states as states
import tess_triangles as tri

CONTACT = 0.010
SWEEP_STEPS = 5
PREFIX = "harvester_"
ROOT = PREFIX + "frame"
WHEEL_PREFIX = PREFIX + "wheel_"
# group root: (part it turns about and skips in every pose, parts it rests on and may touch at rest)
GROUP_CONTACTS = {"header": (ROOT, ()), "cab_shade": (None, (ROOT,)), "sling": (None, ())}


def part_triangles(glb):
    return {glb.nodes[i]["name"]: kit.world_triangles(glb, i) for i in glb.mesh_nodes()}


def touching(a, b):
    near = tri.bounds_overlap(a, b, CONTACT).any()
    return bool(near) and (tri.min_distance(a, b, CONTACT) <= CONTACT or tri.crossing_pairs(a, b) > 0)


def welded(parts):
    """[(node name, welded piece)] for every node: the pieces are what has to touch, not whole nodes."""
    return [(name, piece) for name, triangles in parts.items() for piece in tri.welded_pieces(triangles)]


def floating_pieces(parts):
    """(node, centre) of every welded piece with no chain of contacts to a piece on the ground (lowest point at z 0)."""
    pieces = welded(parts)
    reached = [i for i, (_, piece) in enumerate(pieces) if piece[..., 2].min() <= CONTACT]
    seen, queue = set(reached), list(reached)
    while queue:
        current = queue.pop()
        for i, (_, piece) in enumerate(pieces):
            if i not in seen and touching(pieces[current][1], piece):
                seen.add(i)
                queue.append(i)
    return [(pieces[i][0], np.round(pieces[i][1].reshape(-1, 3).mean(axis=0), 2).tolist()) for i in range(len(pieces)) if i not in seen]


def wheels_off_ground(parts):
    """(name, lowest z) of every wheel whose lowest point is not within CONTACT of the ground."""
    lows = {name: float(t[..., 2].min()) for name, t in parts.items() if name.startswith(WHEEL_PREFIX)}
    return [(name, round(low, 3)) for name, low in lows.items() if abs(low) > CONTACT]


def crossings_with_static(moving, static):
    """Crossing pairs of the moving triangle soup against each static part."""
    return {name: tri.crossing_pairs(moving, triangles) for name, triangles in static.items()}


def pose_matrix(axis, pivot, degrees):
    return kit.rotation_about(np.asarray(axis, float), np.asarray(pivot, float), degrees)


def lift_matrix(direction, distance):
    matrix = np.eye(4)
    matrix[:3, 3] = np.asarray(direction, float) * distance
    return matrix


def posed(triangles, matrix):
    return kit.transform_points(matrix, triangles.reshape(-1, 3)).reshape(-1, 3, 3)


def sweep_problems(moving, static, poses, joint=None, resting=()):
    """Messages for crossings at rest with any static part but `resting` ones, and for new crossings in any pose.

    `joint` is the part the group turns about (its tube ends lie inside the hinge tube), skipped in every pose."""
    rest = crossings_with_static(moving, static)
    problems = [f"rests through {name} ({n} pairs)" for name, n in rest.items() if n and name != joint and name not in resting]
    for label, matrix in poses:
        now = crossings_with_static(posed(moving, matrix), static)
        problems += [f"{label}: {n - rest[name]} new pairs with {name}" for name, n in now.items() if n > rest[name] and name != joint]
    return problems


def group_names(glb, name):
    index = glb.named(PREFIX + name)
    return [glb.nodes[i]["name"] for i in [index] + glb.descendants(index) if "mesh" in glb.nodes[i]]


def hinge_poses(glb, name, label):
    """Poses of the beat `label` about the node origin of `name` in this state, the axis turned with the node."""
    low, high = states.BEATS[label]["range"]
    node = glb.model_matrix(glb.named(PREFIX + name))
    axis = node[:3, :3] @ np.array(states.HINGES[name][1])
    return [(f"{label} {d:.1f} deg", pose_matrix(axis, node[:3, 3], d)) for d in np.linspace(low, high, SWEEP_STEPS)]


def rise_poses(glb):
    """The sling rises along its parent's up axis, `per_step` per fill step."""
    rise = states.BEATS["sling_rise"]
    up = glb.model_matrix(glb.parent[glb.named(PREFIX + "sling")])[:3, :3] @ np.array([0.0, 0.0, 1.0])
    return [(f"sling_rise {rise['per_step'] * k:.2f}", lift_matrix(up, rise["per_step"] * k)) for k in range(1, rise["steps"] + 1)]


BEATS = {
    "header_shudder": ("header", lambda glb: hinge_poses(glb, "header", "header_shudder")),
    "shade_swing": ("cab_shade", lambda glb: hinge_poses(glb, "cab_shade", "shade_swing")),
    "sling_rise": ("sling", rise_poses),
}


def beat_poses(glb):
    """{beat: (group root name, poses)} for the beats whose part is in this state."""
    return {label: (name, poses(glb)) for label, (name, poses) in BEATS.items() if glb.has(PREFIX + name)}


def beat_problems(glb, parts):
    """{beat: messages} for the header, the shade and the sling in this state's pose."""
    out = {}
    for label, (name, pose_list) in beat_poses(glb).items():
        members = group_names(glb, name)
        moving = np.concatenate([parts[m] for m in members])
        static = {k: v for k, v in parts.items() if k not in members}
        joint, resting = GROUP_CONTACTS[name]
        out[label] = sweep_problems(moving, static, pose_list, joint, resting)
    return out


def posed_parts(glb, parts):
    """(pose label, parts) with the moving group of each beat at both ends of its travel."""
    for name, pose_list in beat_poses(glb).values():
        members = set(group_names(glb, name))
        for label, matrix in (pose_list[0], pose_list[-1]):
            yield label, {k: posed(v, matrix) if k in members else v for k, v in parts.items()}


def posed_floating(glb, parts):
    """{pose label: floating pieces} for every posed end of travel."""
    return {label: floating_pieces(moved) for label, moved in posed_parts(glb, parts)}
