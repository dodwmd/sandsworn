"""Tessarine gale marksman (`tessarine-gale-marksman`): game model entry for assets/tools/export_glb.py and run.sh.

Infantry class, +Y forward, soles at z 0. Four wear states (100 / 60 / 25 / 0 = wreck), one material with three 128 px maps
(base colour, tangent normal, ORM), vertex colour R = TEAM mask (neck cloth, cloak), G = wear. The shared builder is the
Meridian figure_model.py; the geometry is the marksman's, the palette and atlas layout are the Tessarine infantry ones.

Node tree: gale_marksman_hips is the root; the legs and the torso hang from it; the gaiters hang from the legs; the head, neck
cloth, sash, cloak (`mantle`) and both arms hang from the torso, the rifle from the right arm, and the stock and forked rest
from the rifle. Every node sits on its joint. Only the rifle carries a rotation (its accumulated damage tilt), so anchor_muzzle
is on its local +Y axis in every state. Walk and fire are node transforms (figure_clip.py).

Parameters (globals before exec, or environment):
  WEAR  SANDSWORN_WEAR  100 / 60 / 25 / 0 (0 = wreck)
Run standalone with `blender -b --python-exit-code 1 --python tess_marksman.py`, or via assets/tools/export_glb.py.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/tessarine/tess_marksman.py")))
for folder in (os.path.normpath(os.path.join(HERE, "..", "meridian")), HERE):
    if folder not in sys.path:
        sys.path.insert(0, folder)
import figure_model as model
import harvester_uv as uvstore
import tess_infantry_uv as atlas
import tess_marksman_geo as geo
from figure_model import merged_mesh
from tess_marksman_data import MODEL

WEAR = int(globals().get("WEAR", os.environ.get("SANDSWORN_WEAR", "100")))
PREFIX = "gale_marksman"
MAPS = os.path.join(HERE, "tess_marksman_maps")
# The probe in assets/tools/dump_corners.py reads these names from the namespace.
__all__ = ["geo", "merged_mesh", "uvstore", "MAPS", "WEAR", "joined_low", "build"]
SPEC = model.Spec(PREFIX, geo, MODEL, MAPS, atlas)


def joined_low(wear=None):
    return model.joined_low(SPEC, WEAR if wear is None else wear)


def build(wear=None):
    return model.build(SPEC, WEAR if wear is None else wear)


if globals().get("BUILD", True):
    build()
