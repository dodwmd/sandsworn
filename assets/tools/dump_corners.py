"""Print a digest of the low-poly (position, UV) corner multiset of a model builder, for determinism checks.

blender -b --factory-startup --python-exit-code 1 --python dump_corners.py -- <harvester.py> <wear> <out.json>
Fails when the committed wear<N>_uv.npy does not match the freshly built mesh.
"""

import hashlib
import json
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import scene_kit as kit

DECIMALS = 4


def load_builder(path, wear):
    namespace = {"__file__": os.path.abspath(path), "WEAR": wear, "BUILD": False}
    exec(compile(open(namespace["__file__"]).read(), namespace["__file__"], "exec"), namespace)
    return namespace


def corner_rows(obj):
    mesh = obj.data
    uv = mesh.uv_layers.active.data
    rows = []
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            rows.append((round(co.x, DECIMALS), round(co.y, DECIMALS), round(co.z, DECIMALS),
                         round(uv[li].uv.x, DECIMALS), round(uv[li].uv.y, DECIMALS)))
    return sorted(rows)


def main():
    path, wear, out = kit.script_args()
    builder = load_builder(path, int(wear))
    parts, _ = builder["geo"].build(False, int(wear))
    mesh = builder["merged_mesh"](parts, "determinism_probe")
    obj = bpy.data.objects.new("determinism_probe", mesh)
    bpy.context.scene.collection.objects.link(obj)
    if not builder["uvstore"].load_uv(obj, builder["MAPS"], int(wear)):
        sys.exit(f"UV file for wear {wear} does not match the built mesh")
    rows = corner_rows(obj)
    digest = hashlib.sha256(json.dumps(rows).encode()).hexdigest()
    with open(out, "w") as handle:
        json.dump({"wear": int(wear), "corners": len(rows), "sha256": digest, "rows": rows}, handle)
    print(f"CORNERS wear={wear} count={len(rows)} sha256={digest}")


main()
