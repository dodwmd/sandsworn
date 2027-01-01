"""Neutral boulder prop (`boulder`): game model entry for assets/tools/export_glb.py.

One GLB per state (chapter 01 1c.3), selected by the pipeline's wear number: WEAR 100 = intact, 60 = cracked, 0 =
destruction (`boulder-intact.glb`, `boulder-cracked.glb`, `boulder-destruction.glb`). The export class is
`prop-1x1` for intact and cracked (envelope checked) and `structure-medium` for destruction (no envelope). +Y is
north, base at z 0, the tile centre at the origin. One material, three 512 px maps (base colour, tangent normal, ORM) on
one atlas, vertex colour R = 0 (neutral, no TEAM zone), G = wear (0.5 at the base to 0.8 on the sun-bleached top, about 0.1 on fresh break faces), B = 0.

Node tree (standing states): `boulder_body` is the root at the tile centre on the ground; pedestal, cap, shoulder,
foot_pile and (cracked) chunk_shifted hang from it, each pivot at its bounding-box centre. `anchor_blast` and
`anchor_dust` are children of the body. Destruction: `boulder_chunk_1` to `boulder_chunk_5` are root nodes, each pivot at
the chunk centre; the motion is in boulder-destruction-anim.json (`sandsworn-prop-clip/1`, boulder_clip.py), never in the GLB.

Parameters (globals before exec, or environment):
  WEAR  SANDSWORN_WEAR  100 / 60 / 0
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/world/boulder.py")))
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import boulder_geo as geo
import boulder_model as model
import harvester_uv as uvstore
from figure_model import merged_mesh

WEAR = int(globals().get("WEAR", os.environ.get("SANDSWORN_WEAR", "100")))
MAPS = os.path.join(HERE, "boulder_maps")
# The probe in assets/tools/dump_corners.py reads these names from the namespace.
__all__ = ["geo", "merged_mesh", "uvstore", "MAPS", "WEAR", "joined_low", "build"]


def joined_low(wear=None):
    return model.joined_low(geo, MAPS, WEAR if wear is None else wear)


def build(wear=None):
    return model.build(geo, MAPS, WEAR if wear is None else wear)


if globals().get("BUILD", True):
    build()
