"""Walk and fire clips of the infantry models as per-frame node transforms (pure Python and numpy, no Blender).

Contract (the same for `infantry` and `meridian-rampart-guard`, written to public/models/meridian/units/<id>-anim.json):

- No armature, no morph targets in the GLB. The limbs are loose part nodes (legs at the hip, arms at the shoulder,
  mantle at the neck). The clip is a list of node-local deltas that a loader applies on top of each node's pose in the
  GLB and bakes into one vertex buffer per frame (baked vertex animation, constitution Principle VII).
- Walk: 8 frames, frame k at phase 2 pi k / 8. The loop closes: frame 8 is frame 0, so play frames 0..7 and wrap. Frame
  0 and frame 4 are the contact poses and frame k + 4 is frame k with left and right swapped. One cycle covers
  `cycle_distance` tiles of travel (4 hip heights times sin of the leg swing: each stance foot moves back by the distance
  the body advances over half a cycle), so the frame advances by distance / cycle_distance * 8.
- Rotation deltas are quaternions (x, y, z, w) turning about the node's own axes: node rotation times delta. Translation
  deltas (glTF, tiles) are in the node's own axes too: the loader adds the node rotation applied to the delta to the node
  translation. Only the fire nodes (rifle, shield) have a rotation, their accumulated damage tilt, so a fire move follows
  the barrel or the shield plane in every wear state. Pivots stay on the joints.
- Valid for wear 100, 60 and 25 (legs and hips are not damaged before the wreck, so the feet bounds hold); the wreck
  is a still pose.
- Fire is one pose of node deltas (`fire`), held for the shot: rifle kick along its local -Y (back along the barrel) or
  shield dip along its local -Z (down the shield plane), flash at anchor_muzzle along its local +Y.
- The guard has no walk arm channels: both arms hold the shield.
"""

import math

import numpy as np

import figure_data as data

ROUND = 6


def x_rotation(degrees):
    half = math.radians(degrees) / 2
    return [round(math.sin(half), ROUND) + 0.0, 0.0, 0.0, round(math.cos(half), ROUND) + 0.0]


def to_gltf(vector):
    x, y, z = vector
    return [round(x, ROUND) + 0.0, round(z, ROUND) + 0.0, round(-y, ROUND) + 0.0]


def rotate_about_x(points, pivot, degrees):
    """Points (n, 3) turned about the X axis through pivot; positive swings a hanging point toward +Y."""
    angle = math.radians(degrees)
    rel = points - pivot
    out = np.empty_like(points)
    out[:, 0] = points[:, 0]
    out[:, 1] = pivot[1] + rel[:, 1] * math.cos(angle) - rel[:, 2] * math.sin(angle)
    out[:, 2] = pivot[2] + rel[:, 1] * math.sin(angle) + rel[:, 2] * math.cos(angle)
    return out


def swing_degrees(model, node, frame):
    """Swing of a node at a frame: legs by LEG_SWING_DEG, arms and mantle by the model's own amplitudes."""
    phase = 2 * math.pi * frame / data.FRAME_COUNT
    legs = {"leg_L": data.LEG_SWING_DEG, "leg_R": -data.LEG_SWING_DEG}
    if node in legs:
        return legs[node] * math.cos(phase)
    if node in model["walk_arms"]:
        return model["walk_arms"][node] * math.cos(phase)
    return model["walk_mantle"] * math.sin(phase)


def lowest_foot(model, legs, frame):
    return min(rotate_about_x(points, pivot, swing_degrees(model, name, frame))[:, 2].min() for name, (pivot, points) in legs.items())


def walk_nodes(model):
    nodes = ["leg_L", "leg_R", *model["walk_arms"]]
    return nodes + (["mantle"] if model["walk_mantle"] else [])


def walk_clip(model, legs):
    """Rotation per node and hips translation per frame. `legs` maps leg node to (pivot, rest vertices) in Blender space."""
    rotation = {node: [x_rotation(swing_degrees(model, node, k)) for k in range(data.FRAME_COUNT)] for node in walk_nodes(model)}
    bob = [-lowest_foot(model, legs, k) for k in range(data.FRAME_COUNT)]
    translation = {"hips": [to_gltf((0.0, 0.0, round(b, ROUND) + 0.0)) for b in bob]}
    return rotation, translation


def cycle_distance(model):
    return round(4 * model["hip_z"] * math.sin(math.radians(data.LEG_SWING_DEG)), ROUND)


def fire_clip(model):
    rotation, translation = {}, {}
    for node, (degrees, shift) in model["fire"].items():
        if degrees:
            rotation[node] = x_rotation(degrees)
        if any(shift):
            translation[node] = to_gltf(shift)
    return {"rotation": rotation, "translation": translation}


def prefixed(prefix, table):
    return {prefix + node: value for node, value in sorted(table.items())}


def clip_document(model, legs):
    rotation, translation = walk_clip(model, legs)
    prefix = model["prefix"] + "_"
    fire = fire_clip(model)
    return {
        "format": "sandsworn-figure-clip/1",
        "id": model["id"],
        "node_prefix": prefix,
        "space": "glTF node-local deltas in the node's own axes; rotation (x, y, z, w) is node rotation times delta, translation is the delta turned by the node rotation and added to the node translation",
        "walk": {
            "frames": data.FRAME_COUNT,
            "loop": "frame 8 equals frame 0: play frames 0..7 and wrap",
            "valid_wear": [100, 60, 25],
            "cycle_distance": cycle_distance(model),
            "rotation": prefixed(prefix, rotation),
            "translation": prefixed(prefix, translation),
        },
        "fire": {"rotation": prefixed(prefix, fire["rotation"]), "translation": prefixed(prefix, fire["translation"])},
    }
