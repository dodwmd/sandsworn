"""Contact rules of the Tessarine lifter GLBs: nothing floats, the pads stand on the ground, moving parts cut through nothing.

Connectivity (tess_harvester_contact_check.floating_pieces): in every state and beat pose each welded piece of every node must
touch, within CONTACT tile, a chain of pieces that reaches a piece on the ground (z 0). Crossings: the rotors spin about their hub
axis and the cradle sways about the spine; each pose is swept against every static part by triangle crossings, so a vane or an
arm that cuts a tube or a sleeve is found, not only a vertex inside a solid.
"""

import numpy as np

import tess_harvester_contact_check as base
import tess_lifter_states as states

PREFIX = "lifter_"
SPIN_DEGREES = (0.0, 30.0, 60.0, 90.0, 120.0)
SWAY_STEPS = 5
PADS = tuple(PREFIX + f"leg_{c}" for c in states.CORNERS)
SWAY_GROUP = ("cradle",)
part_triangles = base.part_triangles
floating_pieces = base.floating_pieces


def group_names(glb, name):
    index = glb.named(PREFIX + name)
    return [glb.nodes[i]["name"] for i in [index] + glb.descendants(index) if "mesh" in glb.nodes[i]]


def spin_poses(glb, corner):
    origin = glb.model_matrix(glb.named(f"{PREFIX}rotor_{corner}"))[:3, 3]
    return [(f"rotor_{corner} {d:g} deg", base.pose_matrix((0.0, 0.0, 1.0), origin, d)) for d in SPIN_DEGREES]


def sway_poses(glb):
    node = glb.model_matrix(glb.named(PREFIX + "cradle"))
    axis = node[:3, :3] @ np.array(states.BEATS["net_sway"]["axis"])
    low, high = states.BEATS["net_sway"]["range"]
    return [(f"net_sway {d:.1f} deg", base.pose_matrix(axis, node[:3, 3], d)) for d in np.linspace(low, high, SWAY_STEPS)]


def beat_groups(glb):
    """{label: (group root, poses)}: one spin group per rotor and the cradle with its net."""
    groups = {f"rotor_{c}": (f"rotor_{c}", spin_poses(glb, c)) for c in states.CORNERS}
    groups["net_sway"] = ("cradle", sway_poses(glb))
    return {label: value for label, value in groups.items() if glb.has(PREFIX + value[0])}


def beat_problems(glb, parts):
    """{beat: messages}; the cradle turns about the spine, whose tube holds its arm ends, so `frame` is its joint."""
    out = {}
    for label, (name, poses) in beat_groups(glb).items():
        members = set(group_names(glb, name))
        moving = np.concatenate([parts[m] for m in members])
        static = {k: v for k, v in parts.items() if k not in members}
        joint = PREFIX + "frame" if name == "cradle" else None
        out[label] = base.sweep_problems(moving, static, poses, joint)
    return out


def posed_parts(glb, parts):
    """(pose label, parts) with each moving group at both ends of its travel (a spin at 60 degrees for the rotors)."""
    for label, (name, poses) in beat_groups(glb).items():
        members = set(group_names(glb, name))
        ends = poses[:1] + poses[-1:] if name == "cradle" else [p for p in poses if "60 deg" in p[0]]
        for pose_label, matrix in ends:
            yield pose_label, {k: base.posed(v, matrix) if k in members else v for k, v in parts.items()}


def posed_floating(glb, parts):
    return {label: floating_pieces(moved) for label, moved in posed_parts(glb, parts)}


def pads_off_ground(parts):
    """(name, lowest z) of every leg whose pad sole is not within CONTACT of the ground."""
    lows = {name: float(parts[name][..., 2].min()) for name in PADS if name in parts}
    return [(name, round(low, 3)) for name, low in lows.items() if abs(low) > base.CONTACT]
