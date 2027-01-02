"""Contact rules of the Tessarine medium tank GLBs: nothing floats, the bogies stand on the ground, moving parts cut through nothing.

Connectivity is the harvester's (tess_harvester_contact_check): in every state and beat pose each welded piece of every node
touches a chain of pieces that reaches the ground. The beats are the turret rear cloth swinging about its front hem, the barrel
recoiling along its own posed axis and the whole turret group traversing 360 degrees; each is swept at rest and in steps, counting triangle crossings against every static part.
"""

import numpy as np

import meridian_bulwark_tank_check as kit
import tess_harvester_contact_check as contact
import tess_tank_states as states

PREFIX = states.PREFIX
TRACK_PREFIX = PREFIX + "track_"
SWEEP_STEPS = 5
YAW_POSES = tuple(f"turret_yaw {d} deg" for d in (90, 180, 270, 355))


def group_names(glb, name):
    index = glb.named(PREFIX + name)
    return [glb.nodes[i]["name"] for i in [index] + glb.descendants(index) if "mesh" in glb.nodes[i]]


def tracks_off_ground(parts):
    """(name, lowest z) of every bogie whose lowest point is not within CONTACT of the ground."""
    lows = {name: float(t[..., 2].min()) for name, t in parts.items() if name.startswith(TRACK_PREFIX)}
    return [(name, round(low, 3)) for name, low in lows.items() if abs(low) > contact.CONTACT]


def swing_poses(glb):
    """The rear cloth turned about its hem pivot, the axis turned with the node, at SWEEP_STEPS angles of its beat range."""
    low, high = states.BEATS["rear_cloth_swing"]["range"]
    node = glb.model_matrix(glb.named(PREFIX + "rear_cloth"))
    axis = node[:3, :3] @ np.array(states.HINGES["rear_cloth"][1])
    return [(f"rear_cloth_swing {d:.1f} deg", contact.pose_matrix(axis, node[:3, 3], d)) for d in np.linspace(low, high, SWEEP_STEPS)]


def recoil_poses(glb):
    """The barrel pushed back along its own posed axis in `steps` equal steps up to the beat distance."""
    beat = states.BEATS["recoil"]
    axis = glb.model_matrix(glb.named(PREFIX + "barrel"))[:3, :3] @ np.array([0.0, 1.0, 0.0])
    axis /= np.linalg.norm(axis)
    return [(f"recoil {beat['distance'] * k / beat['steps']:.2f}", contact.lift_matrix(-axis, beat["distance"] * k / beat["steps"])) for k in range(1, beat["steps"] + 1)]


def yaw_poses(glb):
    """The turret and everything it carries turned about its vertical pivot in 5 degree steps through the full circle."""
    step = states.BEATS["turret_yaw"]["step"]
    node = glb.model_matrix(glb.named(PREFIX + "turret"))
    axis = node[:3, :3] @ np.array([0.0, 0.0, 1.0])
    return [(f"turret_yaw {d:.0f} deg", contact.pose_matrix(axis, node[:3, 3], d)) for d in np.arange(step, 360.0, step)]


BEATS = {"rear_cloth_swing": ("rear_cloth", swing_poses), "recoil": ("barrel", recoil_poses), "turret_yaw": ("turret", yaw_poses)}


def beat_poses(glb):
    """{beat: (part, poses)} for the beats whose part is in this state."""
    return {label: (name, poses(glb)) for label, (name, poses) in BEATS.items() if glb.has(PREFIX + name)}


def beat_problems(glb, parts):
    """{beat: messages}: crossings with a static part at rest or in any pose of the beat."""
    out = {}
    for label, (name, pose_list) in beat_poses(glb).items():
        members = group_names(glb, name)
        moving = np.concatenate([parts[m] for m in members])
        static = {k: v for k, v in parts.items() if k not in members}
        out[label] = contact.sweep_problems(moving, static, pose_list)
    return out


def checked_poses(label, pose_list):
    """The poses of a beat that are posed and tested for floating: both ends and the middle, and for the yaw every listed heading."""
    if label == "turret_yaw":
        return [pose for pose in pose_list if pose[0] in YAW_POSES]
    return list({pose[0]: pose for pose in (pose_list[0], pose_list[len(pose_list) // 2], pose_list[-1])}.values())


def posed_parts(glb, parts):
    """(pose label, parts) with the moving group of each beat in its checked poses."""
    for label, (name, pose_list) in beat_poses(glb).items():
        members = set(group_names(glb, name))
        for pose_label, matrix in checked_poses(label, pose_list):
            yield pose_label, {k: contact.posed(v, matrix) if k in members else v for k, v in parts.items()}


def posed_floating(glb, parts):
    """{pose label: floating pieces} for every posed pose."""
    return {label: contact.floating_pieces(moved) for label, moved in posed_parts(glb, parts)}


def tip_travel(glb, name, poses):
    """Largest distance any vertex of the moving group moves over the poses."""
    points = np.concatenate([glb.world_vertices(glb.named(m)) for m in group_names(glb, name)])
    return max(float(np.linalg.norm(kit.transform_points(matrix, points) - points, axis=1).max()) for _, matrix in poses)
