"""Destruction clip of the boulder as per-frame node transforms (pure Python and numpy, no Blender).

Format `sandsworn-prop-clip/1`, documented once in assets/README.md (Animation sidecars) next to the infantry
`sandsworn-figure-clip/1`. The GLB `boulder-destruction.glb` holds only the start pose; this sidecar holds the motion.

Timeline (chapter 01 1c.5, render seconds from the start of the destruction): each chunk is thrown outward on an arc at a
constant ground speed, turning at a constant rate, and lands between 0.4 and 0.7 s with most of its spin done. It keeps
its ground speed through one bounce of 0.1 tile, slides to a stop by 1.0 s while it rolls onto its largest flat face, then
sinks (0.1 tile, or the chunk's resting height when that is more) and shrinks to scale 0 between 1.0 and 1.8 s. The prop
is removed at `duration` 2.0 s; the last frame is the scale 0 state, so the tile is the flat rock texture of 5.3 and no
rubble decal exists. The blast sprite, chips and dust are particles, not in this file.
"""

import math
from dataclasses import dataclass

import numpy as np

import boulder_resting as resting
import figure_clip as figure

FORMAT = "sandsworn-prop-clip/1"
TIMES = [0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1.0, 1.4, 1.8]
DURATION = 2.0
BEATS = {"blast": [0.0, 0.1], "shatter": [0.0, 0.5], "fall": [0.3, 1.0], "settle_fade": [1.0, 1.8], "end": DURATION}
BOUNCE_HEIGHT, BOUNCE_TIME, SINK = 0.1, 0.2, 0.1
SLIDE_END = SETTLE_START = 1.0
SETTLE_END = 1.8
FLIGHT_SPIN_SHARE = 0.8
BLAST_CENTRE = np.array([0.0, 0.0])


@dataclass(frozen=True)
class Toss:
    fly: float
    slide: float
    landing: float
    arch: float
    turns: int


# node -> throw; fly + slide stays inside 0.5 to 1.2 tiles
TOSSES = {
    "boulder_chunk_1": Toss(0.55, 0.12, 0.5, 0.20, 1),
    "boulder_chunk_2": Toss(0.85, 0.15, 0.7, 0.30, 1),
    "boulder_chunk_3": Toss(0.70, 0.14, 0.6, 0.28, 1),
    "boulder_chunk_4": Toss(0.95, 0.18, 0.6, 0.25, 1),
    "boulder_chunk_5": Toss(0.50, 0.10, 0.4, 0.18, 0),
}


def ease_out(u):
    return 1.0 - (1.0 - min(1.0, max(0.0, u))) ** 2


def quaternion(axis, angle):
    half = angle / 2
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


class Throw:
    """One chunk's motion: arc, bounce and slide with a steady turn onto its resting face, then the sink and shrink."""

    def __init__(self, toss, start, triangles):
        self.toss, self.start = toss, np.array(start, float)
        self.local = triangles.reshape(-1, 3)
        self.direction = outward(start)
        self.axis, face_angle = resting.turn_to_down(resting.resting_normal(triangles))
        self.angle = face_angle + 2 * math.pi * toss.turns
        self.sink = max(SINK, self.rest_height(self.angle))

    def spin_progress(self, t):
        landing = self.toss.landing
        if t <= landing:
            return FLIGHT_SPIN_SHARE * t / landing
        return FLIGHT_SPIN_SHARE + (1 - FLIGHT_SPIN_SHARE) * ease_out((t - landing) / (SLIDE_END - landing))

    def rest_height(self, angle):
        """Pivot height that puts the lowest vertex of the chunk turned by `angle` on the ground (glTF y is up)."""
        return -rotate(self.local, quaternion(self.axis, angle))[:, 1].min()

    def contact_height(self, t):
        return self.rest_height(self.angle * self.spin_progress(t))

    def flight_height(self, t):
        landing = self.toss.landing
        u = min(1.0, t / landing)
        final = self.contact_height(landing)
        arc = self.start[1] + (final - self.start[1]) * u + 4 * self.toss.arch * u * (1 - u)
        return max(arc, self.contact_height(t))

    def height(self, t):
        if t < self.toss.landing:
            return self.flight_height(t)
        bounce = min(1.0, (t - self.toss.landing) / BOUNCE_TIME)
        return self.contact_height(t) + BOUNCE_HEIGHT * 4 * bounce * (1 - bounce) - self.sink * self.settled(t)

    def settled(self, t):
        return min(1.0, max(0.0, (t - SETTLE_START) / (SETTLE_END - SETTLE_START)))

    def ground_distance(self, t):
        toss = self.toss
        if t <= toss.landing:
            return toss.fly * t / toss.landing
        return toss.fly + toss.slide * ease_out((t - toss.landing) / (SLIDE_END - toss.landing))

    def translation(self, t):
        x, z = self.direction * self.ground_distance(t)
        return [x, self.height(t) - self.start[1], z]

    def rotation(self, t):
        return quaternion(self.axis, self.angle * self.spin_progress(t))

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
    """`chunks` maps chunk node name to (start translation in glTF tiles, local triangles (m, 3, 3) in glTF axes)."""
    throws = {node: Throw(TOSSES[node], start, triangles) for node, (start, triangles) in sorted(chunks.items())}
    rotation, translation, scale = channels(throws)
    return {
        "format": FORMAT,
        "id": "boulder-destruction",
        "node_prefix": "boulder_",
        "space": "glTF node-local deltas in the node's own axes; rotation (x, y, z, w) is node rotation times delta, translation is the delta turned by the node rotation and added to the node translation, scale multiplies the node scale about the node origin",
        "clips": {
            "destruction": {
                "frames": len(TIMES),
                "loop": "none: play the frames once at `times`, hold the last frame, remove the prop at `duration`",
                "times": TIMES,
                "duration": DURATION,
                "beats": BEATS,
                "rotation": rotation,
                "translation": translation,
                "scale": scale,
            },
        },
    }
