"""Committed-UV guard for the Tessarine infantry: the stored layout applies to the built mesh and a perturbed one is rejected.

blender -b --factory-startup --python-exit-code 1 --python tess_infantry_uv_check.py [-- <entry script, default tess_infantry.py>]
The marksman runs the same guard with `-- tess_marksman.py`. For each wear state: the committed wear<N>_uv.npy must be
accepted by harvester_uv.load_uv on the freshly built low poly, a copy with one stored vertex position moved by 0.001
tile must be refused, and so must a copy with one row missing. Prints UV_GUARD_OK or exits non-zero.
"""

import os
import sys
import tempfile

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ENTRY_SCRIPT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "tess_infantry.py"
ENTRY = {"__file__": os.path.join(HERE, ENTRY_SCRIPT), "BUILD": False}
exec(open(ENTRY["__file__"]).read(), ENTRY)
MAPS, uvstore, geo = ENTRY["MAPS"], ENTRY["uvstore"], ENTRY["geo"]
MOVED = 0.001


def built_object(wear):
    parts, _ = geo.build(False, wear)
    mesh = ENTRY["merged_mesh"](parts, f"uv_guard_{wear}")
    obj = bpy.data.objects.new(f"uv_guard_{wear}", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def refused(obj, wear, rows):
    with tempfile.TemporaryDirectory() as folder:
        np.save(uvstore.uv_path(folder, wear), rows)
        return not uvstore.load_uv(obj, folder, wear)


def check(wear):
    obj = built_object(wear)
    rows = np.load(uvstore.uv_path(MAPS, wear))
    moved = rows.copy()
    moved[0, 0] += MOVED
    accepted = uvstore.load_uv(obj, MAPS, wear)
    print(f"wear {wear}: committed layout accepted {accepted}, moved vertex refused {refused(obj, wear, moved)}, short file refused {refused(obj, wear, rows[:-1])}")
    return accepted and refused(obj, wear, moved) and refused(obj, wear, rows[:-1])


if not all([check(wear) for wear in (100, 60, 25, 0)]):
    sys.exit("UV_GUARD_FAIL")
print("UV_GUARD_OK")
