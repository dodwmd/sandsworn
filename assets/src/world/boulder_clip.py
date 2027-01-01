"""Destruction clip of the boulder as per-frame node transforms (pure Python and numpy, no Blender).

Where the motion lives: the GLB `boulder-destruction.glb` holds only the start pose (export_animations is off, keyed
frames would be dropped). The motion is the sidecar `boulder-destruction-anim.json`, the contract of the infantry
`<id>-anim.json` files (format `sandsworn-figure-clip/1`, assets/src/meridian/figure_clip.py): no armature and no morph
targets, node-local deltas that a loader applies on top of each node's pose in the GLB and bakes into one vertex buffer
per frame (baked vertex animation, constitution Principle VII). Same space as the infantry clip: rotation deltas are
quaternions (x, y, z, w), node rotation times delta, about the node's own axes; translation deltas are in glTF tiles,
in the node's own axes. The chunk nodes have identity rotation and their pivots at the chunk centres, so the deltas are
also the motion about and of the chunk centre. One addition to the contract, a `scale` channel (uniform, x y z) and a
`destruction` section next to `walk` and `fire`: the chunks shrink to nothing at the end.

Timeline (chapter 01 1c.5, render seconds from the start of the destruction): the chunks are thrown 0.5 to 1.2 tiles on
arcs and land between 0.4 and 0.7 s, bounce once by 0.1 tile, rest, then sink (0.1 tile, or the chunk's resting height when that is more) and shrink to scale 0 between 1.0
and 1.8 s. The prop is removed at `duration` 2.0 s; the last frame is the scale 0 state, so the tile is the flat rock
texture of 5.3 and no rubble decal exists. The blast sprite, chips and dust are particles, not in this file.
"""

import math

import numpy as np

import figure_clip as figure

TIMES = [0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1.0, 1.4, 1.8]
DURATION = 2.0
BEATS = {"blast": [0.0, 0.1], "shatter": [0.0, 0.5], "fall": [0.3, 1.0], "settle_fade": [1.0, 1.8], "end": DURATION}
BOUNCE_HEIGHT, BOUNCE_TIME, SINK = 0.1, 0.2, 0.1
SETTLE_START, SETTLE_END = 1.0, 1.8
# node -> (throw distance in tiles, landing time in s, arch height in tiles, spin degrees, spin axis in glTF axes)
THROWS = {
    "boulder_chunk_1": (0.55, 0.4, 0.22, 200.0, (0.3, 1.0, 0.2)),
    "boulder_chunk_2": (1.00, 0.6, 0.30, 330.0, (1.0, 0.2, 0.4)),
    "boulder_chunk_3": (0.80, 0.5, 0.26, 260.0, (0.2, 0.5, 1.0)),
    "boulder_chunk_4": (1.20, 0.7, 0.34, 400.0, (0.8, 0.6, 0.1)),
    "boulder_chunk_5": (0.90, 0.6, 0.28, 300.0, (0.4, 0.3, 1.0)),
}
BLAST_CENTRE = np.array([0.0, 0.0])


def ease_out(u):
    return 1.0 - (1.0 - min(1.0, max(0.0, u))) ** 2


def quaternion(axis, degrees):
    axis = np.asarray(axis, float)
    axis = axis / np.linalg.norm(axis)
    half = math.radians(degrees) / 2
    return np.array([*(axis * math.sin(half)), math.cos(half)])


def rotate(points, quat):
    x, y, z, w = quat
    matrix = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])
    return points @ matrix.T


def outward(start):
    """Unit direction on the ground (glTF x, z) from the blast centre through the chunk's start position."""
    flat = np.array([start[0], start[2]]) - BLAST_CENTRE
    norm = np.linalg.norm(flat)
    return flat / norm if norm > 1e-6 else np.array([1.0, 0.0])


def rest_height(local, quat):
    """Pivot height that puts the lowest vertex of the rotated chunk on the ground (glTF y is up)."""
    return -rotate(local, quat)[:, 1].min()


class Throw:
    """One chunk's motion: the arc to its landing, one bounce, the rest, then the sink and shrink."""

    def __init__(self, node, start, local):
        self.distance, self.landing, self.arch, spin, axis = THROWS[node]
        self.start, self.final = np.array(start, float), quaternion(axis, spin)
        self.direction = outward(start)
        self.rest = rest_height(local, self.final)
        self.sink = max(SINK, self.rest)
        self.spin_axis, self.spin = axis, spin

    def progress(self, t):
        return t / self.landing

    def flight_height(self, t):
        u = min(1.0, self.progress(t))
        return self.start[1] + (self.rest - self.start[1]) * u + 4 * self.arch * u * (1 - u)

    def height(self, t):
        if t < self.landing:
            return self.flight_height(t)
        bounce = min(1.0, (t - self.landing) / BOUNCE_TIME)
        sunk = self.sink * self.settled(t)
        return self.rest + BOUNCE_HEIGHT * 4 * bounce * (1 - bounce) - sunk

    def settled(self, t):
        return min(1.0, max(0.0, (t - SETTLE_START) / (SETTLE_END - SETTLE_START)))

    def ground_offset(self, t):
        return self.direction * self.distance * ease_out(self.progress(t))

    def translation(self, t):
        x, z = self.ground_offset(t)
        return [x, self.height(t) - self.start[1], z]

    def rotation(self, t):
        return quaternion(self.spin_axis, self.spin * ease_out(self.progress(t)))

    def scale(self, t):
        return 1.0 - self.settled(t)


def vector(values):
    return [round(float(v), figure.ROUND) + 0.0 for v in values]


def channels(throws):
    rotation, translation, scale = {}, {}, {}
    for node, throw in throws.items():
        rotation[node] = [vector(throw.rotation(t)) for t in TIMES]
        translation[node] = [vector(throw.translation(t)) for t in TIMES]
        scale[node] = [vector([throw.scale(t)] * 3) for t in TIMES]
    return rotation, translation, scale


def clip_document(chunks):
    """`chunks` maps chunk node name to (start translation in glTF tiles, local vertices (n, 3) in glTF axes)."""
    throws = {node: Throw(node, start, local) for node, (start, local) in sorted(chunks.items())}
    rotation, translation, scale = channels(throws)
    return {
        "format": "sandsworn-figure-clip/1",
        "id": "boulder-destruction",
        "node_prefix": "boulder_",
        "space": "glTF node-local deltas in the node's own axes; rotation (x, y, z, w) is node rotation times delta, translation is the delta turned by the node rotation and added to the node translation, scale multiplies the node scale",
        "destruction": {
            "frames": len(TIMES),
            "loop": "none: play frames 0..11 once at `times`, hold the last frame, remove the prop at `duration`",
            "times": TIMES,
            "duration": DURATION,
            "beats": BEATS,
            "rotation": rotation,
            "translation": translation,
            "scale": scale,
        },
    }
