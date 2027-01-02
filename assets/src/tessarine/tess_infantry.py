"""Tessarine infantry (`infantry`): game model entry for assets/tools/export_glb.py and run.sh.

Infantry class, +Y forward, soles at z 0. Four wear states (100 / 60 / 25 / 0 = wreck), one material with three 128 px maps
(base colour, tangent normal, ORM), vertex colour R = TEAM mask (shoulder mantle, chest flap, pack cover), G = wear. The shared
builder is the Meridian figure_model.py; the geometry, palette and atlas layout are the Tessarine ones.

Node tree: infantry_hips is the root; the legs and infantry_torso hang from it; the coat, head, mantle, chest flap, sash,
pack and both arms hang from the torso, the bedroll and the water-skin from the pack, and the rifle from infantry_arm_R, the
arm that holds it. Every node sits on its joint. Only the rifle carries a rotation (its accumulated damage tilt), so
anchor_muzzle is on its local +Y axis in every state. Walk and fire are node transforms (figure_clip.py).

Parameters (globals before exec, or environment):
  WEAR  SANDSWORN_WEAR  100 / 60 / 25 / 0 (0 = wreck)
Run standalone with `blender -b --python-exit-code 1 --python tess_infantry.py`, or via assets/tools/export_glb.py.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/tessarine/tess_infantry.py")))
for folder in (os.path.normpath(os.path.join(HERE, "..", "meridian")), HERE):
    if folder not in sys.path:
        sys.path.insert(0, folder)
import figure_model as model
import harvester_uv as uvstore
import tess_infantry_geo as geo
import tess_infantry_uv as atlas
from figure_model import merged_mesh
from tess_infantry_data import MODEL

WEAR = int(globals().get("WEAR", os.environ.get("SANDSWORN_WEAR", "100")))
PREFIX = "infantry"
MAPS = os.path.join(HERE, "tess_infantry_maps")
# The probe in assets/tools/dump_corners.py reads these names from the namespace.
__all__ = ["geo", "merged_mesh", "uvstore", "MAPS", "WEAR", "joined_low", "build"]
SPEC = model.Spec(PREFIX, geo, MODEL, MAPS, atlas)


def joined_low(wear=None):
    return model.joined_low(SPEC, WEAR if wear is None else wear)


def build(wear=None):
    return model.build(SPEC, WEAR if wear is None else wear)


if globals().get("BUILD", True):
    build()
