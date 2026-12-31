"""Preview poses for the artillery as object rotations about each part's own pivot.

The exported model is the stowed travel pose. The outriggers, spade, cradle group and barrel pivot on their hinges, so
deploying and firing are rotations and one translation, exactly what the game animation applies.
"""

import math

import bpy

import artillery_geo as geo

PREFIX = "artillery_"
POSES = ("stowed", "deploy", "aim", "fire")
OUTRIGGER_REMAINING_FOLD = {"stowed": 1.0, "deploy": 0.55, "aim": 0.0, "fire": 0.0}
SPADE_DEGREES = {"stowed": 0.0, "deploy": 55.0, "aim": 105.0, "fire": 105.0}


def part(name):
    return bpy.data.objects[PREFIX + name]


def pose_outriggers(pose):
    folded = OUTRIGGER_REMAINING_FOLD[pose]
    for tag, _, hy in geo.OUTRIGGERS:
        part(f"outrigger_{tag}").rotation_euler.x = math.radians(-geo.fold_degrees(hy) * (1.0 - folded))


def pose_gun(pose):
    elevated = pose in ("aim", "fire")
    part("cradle").rotation_euler.x = math.radians(geo.ELEV_FIRE if elevated else 0.0)
    if pose == "fire":
        part("barrel").location.y -= geo.RECOIL


def apply(pose):
    """Deploy or fire the intact model; the stowed pose is the built mesh and needs no change."""
    if pose == "stowed":
        return
    pose_outriggers(pose)
    part("spade").rotation_euler.x = math.radians(SPADE_DEGREES[pose])
    pose_gun(pose)
