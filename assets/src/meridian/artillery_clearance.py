"""Triangle overlap check of the committed artillery GLBs in the stowed, deploy, aim and fire poses.

blender -b --factory-startup --python artillery_clearance.py -- <dir with artillery*.glb>
Imports each GLB, stacks the artillery_pose.py poses on its damage rest pose and BVH-tests every animated part against
every other part. Pairs that are one rigid assembly (cradle, shield, barrel) are skipped. Prints CLEARANCE_OK or the
overlapping part pairs and exits non-zero.
"""

import itertools
import os
import sys

import bpy
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import artillery_pose as pose_module

GLBS = ("artillery.glb", "artillery-wear60.glb", "artillery-wear25.glb", "artillery-wreck.glb")
MOVERS = ("cradle", "shield", "barrel", "barrel_tip", "spade", "outrigger_FL", "outrigger_FR", "outrigger_BL", "outrigger_BR")
RIGID = {frozenset(pair) for pair in itertools.combinations(("cradle", "shield", "barrel"), 2)}


def clear_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)


def model_parts():
    prefix = pose_module.PREFIX
    return {o.name[len(prefix) :]: o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith(prefix)}


def tree_of(obj):
    mesh = obj.data
    mesh.calc_loop_triangles()
    verts = [obj.matrix_world @ v.co for v in mesh.vertices]
    triangles = [tuple(t.vertices) for t in mesh.loop_triangles]
    return BVHTree.FromPolygons(verts, triangles, all_triangles=True)


def clashing_pairs(parts):
    bpy.context.view_layer.update()
    trees = {name: tree_of(obj) for name, obj in parts.items()}
    found = []
    for a, b in itertools.combinations(sorted(parts), 2):
        if (a not in MOVERS and b not in MOVERS) or frozenset((a, b)) in RIGID:
            continue
        count = len(trees[a].overlap(trees[b]))
        if count:
            found.append(f"{a}/{b}:{count}")
    return found


def rest_bases(parts):
    return {name: obj.matrix_basis.copy() for name, obj in parts.items()}


def check_glb(path):
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=path)
    parts = model_parts()
    rest = rest_bases(parts)
    failures = []
    for pose in pose_module.POSES:
        for name, obj in parts.items():
            obj.matrix_basis = rest[name]
        pose_module.apply(pose)
        failures += [f"{os.path.basename(path)} {pose} {pair}" for pair in clashing_pairs(parts)]
    return failures


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    failures = []
    for name in GLBS:
        failures += check_glb(os.path.join(os.path.abspath(args[0]), name))
    for line in failures:
        print("CLASH", line)
    print("CLEARANCE_OK" if not failures else f"CLEARANCE_FAILED {len(failures)}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
