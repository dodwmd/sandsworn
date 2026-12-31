"""Meridian Rampart Guard (`meridian-rampart-guard`): game model entry for assets/tools/export_glb.py and run.sh.

Infantry class, +Y forward, soles at z 0. Four wear states (100 / 60 / 25 / 0 = wreck), one material with three 128 px
maps (base colour, tangent normal, ORM), vertex colour R = TEAM mask, G = wear. The shared builder is figure_model.py.

Node tree: meridian_rampart_guard_hips is the root; the legs, the torso and the shield hang from it; head, backpack
and both arms hang from the torso. anchor_muzzle is a child of the shield and sits in the sight slot, so the flash
follows the shield when it dips (0.04 along its local -Z on fire). Every node sits on its joint (hip, shoulder, neck,
grip). Only the shield carries a rotation: its damage tilt, with the geometry built at rest in node space. Both arms
hold the shield, so they do not swing; walk and fire are node transforms (figure_clip.py).

Parameters (globals before exec, or environment):
  WEAR  SANDSWORN_WEAR  100 / 60 / 25 / 0 (0 = wreck)
Run standalone with `blender -b --python meridian_rampart_guard.py`, or via assets/tools/export_glb.py.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/meridian/meridian_rampart_guard.py")))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import figure_model as model
import harvester_uv as uvstore
import meridian_rampart_guard_geo as geo
from figure_data import GUARD
from figure_model import merged_mesh

WEAR = int(globals().get("WEAR", os.environ.get("SANDSWORN_WEAR", "100")))
PREFIX = "meridian_rampart_guard"
MAPS = os.path.join(HERE, "meridian_rampart_guard_maps")
# The probe in assets/tools/dump_corners.py reads these names from the namespace.
__all__ = ["geo", "merged_mesh", "uvstore", "MAPS", "WEAR", "joined_low", "build"]
SPEC = model.Spec(PREFIX, geo, GUARD, MAPS)


def joined_low(wear=None):
    return model.joined_low(SPEC, WEAR if wear is None else wear)


def build(wear=None):
    return model.build(SPEC, WEAR if wear is None else wear)


if globals().get("BUILD", True):
    build()
