"""The committed UV files must apply to the built mesh, and a perturbed file must be rejected.

blender -b --factory-startup --python-exit-code 1 --python ridge_skiff_uv_check.py
Per wear state: the committed wear<N>_uv.npy is accepted, and a copy with one loop position moved by 0.01 tile is rejected
(the mesh would be unwrapped again). Prints UV_CHECK_OK, or one FAIL line per finding and exits non-zero.
"""

import os
import shutil
import sys
import tempfile

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
for path in (HERE, os.path.join(HERE, "..", "meridian")):
    sys.path.insert(0, path)
import harvester_uv as uvstore
import ridge_skiff_geo as geo
import ridge_skiff_states as states
import structure_export as export

PERTURBATION = 0.01
MAPS = os.path.join(HERE, "ridge_skiff_maps")


def built_object(wear):
    parts, _ = geo.build(False, wear)
    mesh = export.merged_mesh(parts, f"uv_check_{wear}")
    obj = bpy.data.objects.new(f"uv_check_{wear}", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def accepted(obj, directory, wear):
    return uvstore.stored_rows(obj.data, uvstore.uv_path(directory, wear)) is not None


def findings(wear, scratch):
    obj = built_object(wear)
    found = [] if accepted(obj, MAPS, wear) else [f"wear {wear}: the committed UV file does not match the built mesh"]
    rows = np.load(uvstore.uv_path(MAPS, wear))
    rows[len(rows) // 2, 0] += PERTURBATION
    np.save(uvstore.uv_path(scratch, wear), rows)
    if accepted(obj, scratch, wear):
        found.append(f"wear {wear}: a UV file with a loop moved by {PERTURBATION} was accepted")
    return found


def main():
    scratch = tempfile.mkdtemp()
    try:
        found = [line for wear in states.ORDER for line in findings(wear, scratch)]
    finally:
        shutil.rmtree(scratch)
    print("\n".join(f"FAIL {line}" for line in found))
    print("UV_CHECK_OK" if not found else f"UV_CHECK_FAILED {len(found)}")
    sys.exit(1 if found else 0)


if __name__ == "__main__":
    main()
