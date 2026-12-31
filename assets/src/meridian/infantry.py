"""Meridian Rifle Squad (`infantry`): game model entry for assets/tools/export_glb.py and run.sh.

Infantry class, +Y forward, soles at z 0. Four wear states (100 / 60 / 25 / 0 = wreck), one material with three 128 px
maps (base colour, tangent normal, ORM), vertex colour R = TEAM mask, G = wear. The shared builder is figure_model.py.

Node tree: infantry_hips is the root; the legs and infantry_torso hang from it; head, mantle, backpack, shoulder plate
and both arms hang from the torso, and the rifle hangs from infantry_arm_R, the arm that holds it. Every node sits on its
joint (hip, shoulder, neck, grip). Only the rifle carries a rotation: its accumulated damage tilt, with the geometry
built at rest in node space. anchor_muzzle is a child of the rifle on its local +Y axis (the barrel) in every state, so
the fire kick is a move along the rifle's local -Y. Walk and fire are node transforms (figure_clip.py).

Parameters (globals before exec, or environment):
  WEAR  SANDSWORN_WEAR  100 / 60 / 25 / 0 (0 = wreck)
Run standalone with `blender -b --python infantry.py`, or via assets/tools/export_glb.py.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/meridian/infantry.py")))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import figure_model as model
import harvester_uv as uvstore
import infantry_geo as geo
from figure_data import INFANTRY
from figure_model import merged_mesh

WEAR = int(globals().get("WEAR", os.environ.get("SANDSWORN_WEAR", "100")))
PREFIX = "infantry"
MAPS = os.path.join(HERE, "infantry_maps")
# The probe in assets/tools/dump_corners.py reads these names from the namespace.
__all__ = ["geo", "merged_mesh", "uvstore", "MAPS", "WEAR", "joined_low", "build"]
SPEC = model.Spec(PREFIX, geo, INFANTRY, MAPS)


def joined_low(wear=None):
    return model.joined_low(SPEC, WEAR if wear is None else wear)


def build(wear=None):
    return model.build(SPEC, WEAR if wear is None else wear)


if globals().get("BUILD", True):
    build()
