"""Contact rules of the Tessarine scout buggy GLBs: nothing floats, wheels stand on the ground, moving parts clear their full range.

Connectivity and the triangle-crossing queries are the harvester's (tess_harvester_contact_check, which takes triangle soups);
this module names the buggy's parts and poses. Beats: the visor flap about its top hem, the gun recoil along the barrel and the gun
yaw about the post axis. Each is swept in steps over its whole range against every static part. The wheel sweep turns the tyre
(every triangle outboard of the inner tyre face) about its axle a full turn in 15 degree steps against every other node.
"""

import numpy as np

import tess_buggy_states as states
import tess_harvester_contact_check as contact

PREFIX = states.PREFIX
WHEEL_PREFIX = PREFIX + "wheel_"
TYRE_INNER_X = states.WHEEL_X - 0.045 - 0.001
SWEEP_STEPS = 5
SPIN_STEP = 15
RECOIL_STEPS = 3
# group root: (part it turns about and skips in every pose, parts it rests on and may touch at rest)
GROUP_CONTACTS = {"visor": ("hoop", ()), "gun": ("post", ())}


def node(glb, name):
    return glb.named(PREFIX + name)


def group_names(glb, name):
    index = node(glb, name)
    return [glb.nodes[i]["name"] for i in [index] + glb.descendants(index) if "mesh" in glb.nodes[i]]


def hinge_poses(glb, name, label, low, high, axis):
    """Poses of the beat `label` about the node origin of `name`, the axis turned with the node."""
    matrix = glb.model_matrix(node(glb, name))
    axis = matrix[:3, :3] @ np.asarray(axis, float)
    return [(f"{label} {d:.1f} deg", contact.pose_matrix(axis, matrix[:3, 3], d)) for d in np.linspace(low, high, SWEEP_STEPS)]


def visor_poses(glb):
    low, high = states.BEATS["visor_flap"]["range"]
    return hinge_poses(glb, "visor", "visor_flap", low, high, states.HINGES["visor"][1])


def yaw_poses(glb):
    beat = states.BEATS["gun_yaw"]
    low, high = beat["range"]
    return hinge_poses(glb, "gun", "gun_yaw", low, high, beat["axis"])


def recoil_poses(glb):
    """The gun slides back along its barrel: the barrel is the node's local +Y, the recoil moves it along -Y."""
    matrix = glb.model_matrix(node(glb, "gun"))
    back = -(matrix[:3, :3] @ np.array([0.0, 1.0, 0.0]))
    travel = states.BEATS["gun_recoil"]["travel"]
    return [(f"gun_recoil {travel * k / RECOIL_STEPS:.3f}", contact.lift_matrix(back, travel * k / RECOIL_STEPS)) for k in range(1, RECOIL_STEPS + 1)]


BEATS = {
    "visor_flap": ("visor", visor_poses),
    "gun_recoil": ("gun", recoil_poses),
    "gun_yaw": ("gun", yaw_poses),
}


def beat_poses(glb):
    """{beat: (group root name, poses)} for the beats whose part is in this state."""
    return {label: (name, poses(glb)) for label, (name, poses) in BEATS.items() if glb.has(PREFIX + name)}


def beat_problems(glb, parts):
    """{beat: messages} for the visor and the gun in this state's pose."""
    out = {}
    for label, (name, pose_list) in beat_poses(glb).items():
        members = group_names(glb, name)
        moving = np.concatenate([parts[m] for m in members])
        static = {k: v for k, v in parts.items() if k not in members}
        joint, resting = GROUP_CONTACTS[name]
        out[label] = contact.sweep_problems(moving, static, pose_list, PREFIX + joint, tuple(PREFIX + r for r in resting))
    return out


def posed_parts(glb, parts):
    """(pose label, parts) with the moving group of each beat at both ends of its travel."""
    for name, pose_list in beat_poses(glb).values():
        members = set(group_names(glb, name))
        for label, matrix in (pose_list[0], pose_list[-1]):
            yield label, {k: contact.posed(v, matrix) if k in members else v for k, v in parts.items()}


def posed_floating(glb, parts):
    """{pose label: floating pieces} for every posed end of travel."""
    return {label: contact.floating_pieces(moved) for label, moved in posed_parts(glb, parts)}


def wheels_off_ground(parts):
    """(name, lowest z) of every wheel whose lowest point is not within the contact tolerance of the ground."""
    lows = {name: float(t[..., 2].min()) for name, t in parts.items() if name.startswith(WHEEL_PREFIX)}
    return [(name, round(low, 3)) for name, low in lows.items() if abs(low) > contact.CONTACT]


def split_tyre(triangles):
    """(tyre triangles, the rest of the wheel node): the tyre lies wholly outboard of the inner tyre face."""
    outboard = np.abs(triangles[..., 0]).min(axis=1) >= TYRE_INNER_X
    return triangles[outboard], triangles[~outboard]


def spin_poses(glb, name):
    matrix = glb.model_matrix(glb.named(name))
    axis = matrix[:3, :3] @ np.array([1.0, 0.0, 0.0])
    return [(f"spin {d} deg", contact.pose_matrix(axis, matrix[:3, 3], d)) for d in range(SPIN_STEP, 360, SPIN_STEP)]


def wheel_spin_problems(glb, parts):
    """{wheel: messages}: the tyre turned about its axle crosses no other node at any 15 degree step."""
    out = {}
    for name in [n for n in parts if n.startswith(WHEEL_PREFIX)]:
        tyre, _ = split_tyre(parts[name])
        static = {k: v for k, v in parts.items() if k != name}
        out[name] = contact.sweep_problems(tyre, static, spin_poses(glb, name))
    return out
