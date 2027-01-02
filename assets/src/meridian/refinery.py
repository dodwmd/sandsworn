"""Meridian refinery: low-poly game model (entry for assets/tools/export_glb.py and run.sh).

Builds the game mesh from refinery_geo.py, unwraps one atlas, splits it into named parts with their pivots and wires one
material from the baked maps in refinery_maps/ (base colour, tangent normal, ORM). Vertex colour: R = TEAM mask, G = wear,
B = 0. Structure-medium class, +Y forward, intake dock east, slab underside at z 0.

Node tree: the gantry head rides on the gantry legs and is the one animated node (a move along Z); every other part is a root
node. Anchors sit under their host part. The head keeps its rest geometry around its pivot and carries its damage as the node
transform; every other part carries its damage in its geometry.

Parameters (globals before exec, or environment):
  WEAR  SANDSWORN_WEAR  100 / 60 / 25 / 0 (0 = wreck)
Run standalone with `blender -b --python-exit-code 1 --python refinery.py`, or via assets/tools/run.sh.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/meridian/refinery.py")))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import refinery_geo as geo
import structure_export as export

WEAR = int(globals().get("WEAR", os.environ.get("SANDSWORN_WEAR", "100")))
PREFIX = "refinery"
MAPS = os.path.join(HERE, "refinery_maps")
uvstore = export.uvstore
merged_mesh = export.merged_mesh


def bake_command(wear):
    return f"blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/meridian/refinery_bake.py -- {wear}"


def joined_low(wear=None):
    return export.joined_low(geo, PREFIX, MAPS, WEAR if wear is None else wear)


def build(wear=None):
    wear = WEAR if wear is None else wear
    return export.build_model(PREFIX, geo, MAPS, wear, bake_command(wear))


if globals().get("BUILD", True):
    build()
