"""Contact rules of the Tessarine harvester GLBs: nothing floats, wheels stand on the ground, moving parts do not cut through the frame.

Connectivity: in every state each mesh node must touch (gap at most CONTACT tile, or overlap) a chain of nodes that reaches the
frame, and every wheel's lowest point sits on the ground. Crossings: a triangle pair crosses when an edge passes through the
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
    return tri.min_distance(a, b, CONTACT) <= CONTACT or tri.crossing_pairs(a, b) > 0


def floating_parts(parts):
    """Names of the nodes with no chain of contacts to the frame."""
    reached, queue = {ROOT}, [ROOT]
    while queue:
        current = queue.pop()
        for name, triangles in parts.items():
            if name not in reached and touching(parts[current], triangles):
                reached.add(name)
                queue.append(name)
    return sorted(set(parts) - reached)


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


def beat_problems(glb, parts):
    """{beat: messages} for the header, the shade and the sling in this state's pose."""
    poses = {
        "header_shudder": ("header", hinge_poses(glb, "header", "header_shudder")),
        "shade_swing": ("cab_shade", hinge_poses(glb, "cab_shade", "shade_swing")),
        "sling_rise": ("sling", rise_poses(glb)),
    }
    out = {}
    for label, (name, pose_list) in poses.items():
        members = group_names(glb, name)
        moving = np.concatenate([parts[m] for m in members])
        static = {k: v for k, v in parts.items() if k not in members}
        joint, resting = GROUP_CONTACTS[name]
        out[label] = sweep_problems(moving, static, pose_list, joint, resting)
    return out
