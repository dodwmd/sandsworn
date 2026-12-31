"""Preview poses for the artillery as node transforms about each part's own pivot, stacked on the damage rest pose.

The exported model is the stowed travel pose. The outriggers, spade, cradle group and barrel pivot on their hinges, so
deploying and firing are rotations and one translation, exactly what the game animation applies. A part that carries
damage as a node rotation (cradle droop, spade lean, a sprung outrigger) keeps it: the cradle and spade add the pose
rotation to it, an outrigger never folds back past where it already hangs.
"""

import math

import bpy
from mathutils import Matrix

import artillery_geo as geo

PREFIX = "artillery_"
POSES = ("stowed", "deploy", "aim", "fire")
OUTRIGGER_UNFOLD_DEGREES = {"stowed": 0.0, "deploy": 49.5, "aim": 90.0, "fire": 90.0}
SPADE_DEGREES = {"stowed": 0.0, "deploy": 55.0, "aim": 105.0, "fire": 105.0}


def part(name):
    return bpy.data.objects.get(PREFIX + name)


def rotation_x(degrees):
    return Matrix.Rotation(math.radians(degrees), 4, "X")


def stack(obj, local):
    obj.matrix_basis = obj.matrix_basis @ local


def unfold_sign(hy):
    return -geo.fold_degrees(hy) / 90


def pose_outriggers(pose):
    for tag, _, hy in geo.OUTRIGGERS:
        obj = part(f"outrigger_{tag}")
        if obj is None:
            continue
        sign = unfold_sign(hy)
        hanging = sign * math.degrees(obj.matrix_basis.to_euler().x)
        unfold = max(hanging, OUTRIGGER_UNFOLD_DEGREES[pose])
        obj.matrix_basis = Matrix.Translation(obj.matrix_basis.translation) @ rotation_x(sign * unfold)


def pose_gun(pose):
    if pose not in ("aim", "fire"):
        return
    stack(part("cradle"), rotation_x(geo.ELEV_FIRE))
    if pose == "fire":
        stack(part("barrel"), Matrix.Translation((0.0, -geo.RECOIL, 0.0)))


def apply(pose):
    """Deploy or fire the model on top of its damage pose; the stowed pose is the built mesh and needs no change."""
    if pose == "stowed":
        return
    pose_outriggers(pose)
    stack(part("spade"), rotation_x(SPADE_DEGREES[pose]))
    pose_gun(pose)
