"""Meridian slab-works: low-poly game model (entry for assets/tools/export_glb.py and run.sh).

Builds the game mesh from slab_works_geo.py, unwraps one atlas, splits it into named parts with their pivots and wires one
material from the baked maps in slab_works_maps/ (base colour, tangent normal, ORM). Vertex colour: R = TEAM mask, G = wear,
B = 0. Structure-medium class, +Y forward, gate bay south, slab underside at z 0.

Node tree: the gate door rides on the gate frame, the gantry carriage on the gantry rail, the roof vents on the roof panel
they stand on. Anchors sit under their host part: anchor_gate_dust on the frame, anchor_stack_dust on the stack,
anchor_gantry_hook on the carriage (not in the wreck), smoke_hall and smoke_break on the walls and smoke_roof on roof_1
(wear 25; the wreck keeps the first two). The guy_anchors part stands on the roof around the stack and is gone in the wreck.
The door and the carriage animate, so their meshes stay at rest around their pivot and their damage is the node transform;
every other part carries its damage in its geometry.

Parameters (globals before exec, or environment):
  WEAR  SANDSWORN_WEAR  100 / 60 / 25 / 0 (0 = wreck)
Run standalone with `blender -b --python-exit-code 1 --python slab_works.py`, or via assets/tools/run.sh.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/meridian/slab_works.py")))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import slab_works_geo as geo
import structure_export as export

WEAR = int(globals().get("WEAR", os.environ.get("SANDSWORN_WEAR", "100")))
PREFIX = "slab_works"
MAPS = os.path.join(HERE, "slab_works_maps")
uvstore = export.uvstore


merged_mesh = export.merged_mesh


def bake_command(wear):
    return f"blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/meridian/slab_works_bake.py -- {wear}"


def joined_low(wear=None):
    return export.joined_low(geo, PREFIX, MAPS, WEAR if wear is None else wear)


def build(wear=None):
    wear = WEAR if wear is None else wear
    return export.build_model(PREFIX, geo, MAPS, wear, bake_command(wear))


if globals().get("BUILD", True):
    build()
