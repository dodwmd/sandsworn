"""Committed-UV guard for the Tessarine harvester: the stored layout applies to the built mesh and a perturbed one is rejected.

blender -b --factory-startup --threads 6 --python-exit-code 1 --python tess_harvester_uv_check.py
For each wear state: the committed wear<N>_uv.npy must be accepted by harvester_uv.load_uv on the freshly built low poly,
and a copy with one stored vertex position moved by 0.001 tile must be refused. Prints UV_GUARD_OK or exits non-zero.
"""

import os
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
sys.path.insert(0, HERE)
import harvester_uv as uvstore

ENTRY = {"__file__": os.path.join(HERE, "tess_harvester.py"), "BUILD": False}
exec(open(ENTRY["__file__"]).read(), ENTRY)
MAPS = ENTRY["MAPS"]
MOVED = 0.001


def perturbed_copy(wear, folder):
    rows = np.load(uvstore.uv_path(MAPS, wear))
    rows[0, 0] += MOVED
    np.save(uvstore.uv_path(folder, wear), rows)


def check(wear):
    obj, _, _ = ENTRY["low_object"](wear)
    accepted = uvstore.load_uv(obj, MAPS, wear)
    with tempfile.TemporaryDirectory() as folder:
        perturbed_copy(wear, folder)
        refused = not uvstore.load_uv(obj, folder, wear)
    print(f"wear {wear}: committed layout accepted {accepted}, perturbed layout refused {refused}")
    return accepted and refused


if not all([check(wear) for wear in (100, 60, 25, 0)]):
    raise SystemExit("UV_GUARD_FAIL")
print("UV_GUARD_OK")
