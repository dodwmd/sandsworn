"""The dock lane: the one place that knows the parked harvester (plain Python with numpy, no Blender).

The lane is the strip of the apron the harvester backs along: it enters from the ring tile (x RING_TILE_X), stops with its centre on
DOCK_X, cab east and hopper west (yaw YAW_DEGREES), and stands on FLOOR, the grade of the ring tile. The harvester's shape is read
from the shipped harvester.glb, never copied: its parts, its wheel contacts, its width, its tail and the top of its load. The
anchor, the post spacing, the hood height and every dock test are derived from this module. Points are source axes (x, y, z up).
"""

import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
from compare_glb import accessor, read_glb, world_matrices

HARVESTER_GLB = os.path.join(HERE, "..", "..", "..", "public", "models", "meridian", "units", "harvester.glb")
PREFIX = "harvester_"
DOCK_X, FLOOR, YAW_DEGREES, RING_TILE_X = 1.54, 0.0, -90.0, 2.0
POST_CLEARANCE, HOOD_CLEARANCE = 0.05, 0.08
CONTACT_BAND = 0.005
LOAD_PART = "load_100"


def to_source(points):
    """glTF axes (x, y up, -z forward) to source axes (x, y forward, z up)."""
    return np.c_[points[:, 0], -points[:, 2], points[:, 1]]


def part_triangles(document, binary, node, matrix):
    """One mesh node as (count, 3, 3) source-axis triangles, node matrix applied."""
    parts = []
    for primitive in document["meshes"][node["mesh"]]["primitives"]:
        positions = accessor(document, binary, primitive["attributes"]["POSITION"]).astype(np.float64)
        world = to_source((np.c_[positions, np.ones(len(positions))] @ matrix.T)[:, :3])
        parts.append(world[accessor(document, binary, primitive["indices"]).ravel().reshape(-1, 3)])
    return np.concatenate(parts)


def read_parts(path):
    document, binary = read_glb(path)
    matrices = world_matrices(document)
    return {
        node["name"].removeprefix(PREFIX): part_triangles(document, binary, node, matrices[i])
        for i, node in enumerate(document["nodes"]) if "mesh" in node
    }


def ceil_hundredth(value):
    return math.ceil(round(value * 100, 6)) / 100


def yaw_matrix(x, z):
    yaw = math.radians(YAW_DEGREES)
    matrix = np.eye(4)
    matrix[:2, :2] = [[math.cos(yaw), -math.sin(yaw)], [math.sin(yaw), math.cos(yaw)]]
    matrix[:3, 3] = (x, 0.0, z)
    return matrix


class Lane:
    """The harvester as shipped (forward +Y, wheels on z 0) and where it stands."""

    def __init__(self, parts):
        self.parts = parts
        every = np.concatenate([t.reshape(-1, 3) for t in parts.values()])
        self.half_width = float(np.abs(every[:, 0]).max())
        self.tail = float(every[:, 1].min())
        self.load_top = float(parts[LOAD_PART][..., 2].max())
        load = parts[LOAD_PART].reshape(-1, 3)
        self.load_centre = float((load[:, 1].min() + load[:, 1].max()) / 2)

    def parked(self, x=DOCK_X, lift=0.0):
        """Every harvester part's triangles in the refinery's frame, centre on (x, 0) and standing `lift` above the lane floor."""
        matrix = yaw_matrix(x, FLOOR + lift)
        return {name: (np.c_[t.reshape(-1, 3), np.ones(3 * len(t))] @ matrix.T)[:, :3].reshape(-1, 3, 3) for name, t in self.parts.items()}

    def wheel_contacts(self, x=DOCK_X, lift=0.0):
        """Per wheel, the points of its tread on the ground (the lowest ring of the tyre) in the refinery's frame."""
        contacts = {}
        for name, triangles in self.parked(x, lift).items():
            if name.startswith("wheel_"):
                points = triangles.reshape(-1, 3)
                contacts[name] = np.unique(points[points[:, 2] <= points[:, 2].min() + CONTACT_BAND].round(6), axis=0)
        return contacts

    def posts_half_gap(self):
        """Half the clear width between the two gantry posts: the harvester's half width and the clearance, to the next centimetre."""
        return ceil_hundredth(self.half_width + POST_CLEARANCE)

    def hood_rest(self, travel):
        """Height of the hood's underside at rest: over the load, the clearance, and the travel."""
        return FLOOR + self.load_top + HOOD_CLEARANCE + travel

    def posts_x(self):
        """Centre of the hopper and load, to the next centimetre: where the posts stand."""
        return round(DOCK_X + self.load_centre, 2)

    def tail_x(self):
        return DOCK_X + self.tail


LANE = Lane(read_parts(HARVESTER_GLB))
