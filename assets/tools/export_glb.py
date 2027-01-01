"""Export a model to GLB with the assets/README.md settings and check its budget.

blender -b --python-exit-code 1 --python export_glb.py -- <model.blend|model.py> <size_class> <out.glb>
<size_class> is a key of scene_kit.SIZE_CLASSES (prop-1x1 for a neutral one-tile prop: the boulder's intact and cracked states).
Exits non-zero, without writing the GLB, when over budget, outside the class bounding-box envelope,
with more than one material or off the ground.
In the wreck state (int(SANDSWORN_WEAR) == 0, parsed as the model scripts do) only the lower height bound
of the envelope is skipped, so a slumped or kneeling figure or a low ruin within the class footprint can export.
A figure lying flat is longer than the infantry length cap and is still rejected. Footprint bounds, upper bounds,
triangles, materials and base at 0 still apply.
"""

import argparse
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scene_kit as kit

TRIANGLE_BUDGETS = {name: spec["tris"][1] for name, spec in kit.SIZE_CLASSES.items()}
MAX_MATERIALS = 1
ENVELOPE_SLACK = 0.95
HEIGHT_AXIS = 2


def parse():
    parser = argparse.ArgumentParser()
    parser.add_argument("model")
    parser.add_argument("size_class", choices=sorted(TRIANGLE_BUDGETS))
    parser.add_argument("output")
    return parser.parse_args(kit.script_args())


def triangle_count(meshes):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total = 0
    for obj in meshes:
        mesh = obj.evaluated_get(depsgraph).to_mesh()
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
        obj.evaluated_get(depsgraph).to_mesh_clear()
    return total


def material_count(meshes):
    return len({slot.material for obj in meshes for slot in obj.material_slots if slot.material})


def is_wreck_state():
    return int(os.environ.get("SANDSWORN_WEAR", "100")) == 0


def envelope_notes(size, env, wreck=False):
    if env is None:
        return []
    names = ("length", "width", "height")
    dims = (size.y, size.x, size.z)
    return [
        f"{n} {d:.2f} outside class envelope {lo:.2f}-{hi:.2f}"
        for axis, (n, d, (lo, hi)) in enumerate(zip(names, dims, env))
        if (d < lo * ENVELOPE_SLACK and not (wreck and axis == HEIGHT_AXIS)) or d > hi * 1.0001
    ]


def check_budget(meshes, size_class):
    lo, hi = kit.model_bounds()
    size = hi - lo
    tris = triangle_count(meshes)
    mats = material_count(meshes)
    budget = TRIANGLE_BUDGETS[size_class]
    on_ground = abs(lo.z) < 1e-3
    print(f"BUDGET class={size_class} triangles={tris}/{budget} materials={mats}/{MAX_MATERIALS}")
    print(f"BUDGET bbox_tiles={size.x:.2f} x {size.y:.2f} x {size.z:.2f} min=({lo.x:.2f}, {lo.y:.2f}, {lo.z:.2f})")
    problems = []
    target = kit.SIZE_CLASSES[size_class]["tris"][0]
    if tris > budget:
        problems.append("triangles over budget")
    elif tris > target:
        print(f"BUDGET note: triangles {tris} over class target {target}")
    problems.extend(envelope_notes(size, kit.SIZE_CLASSES[size_class]["env"], is_wreck_state()))
    if mats > MAX_MATERIALS:
        problems.append("more than one material")
    if not on_ground:
        problems.append(f"base not at z=0 (min z={lo.z:.3f})")
    print("BUDGET " + ("PASS" if not problems else "FAIL: " + "; ".join(problems)))
    return not problems


def export(meshes, path):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    kit_objs = kit.kit_objects()
    for obj in bpy.context.scene.objects:
        if obj.type == "EMPTY" and obj not in kit_objs:
            obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_skins=False,
        export_image_format="AUTO",
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
    )
    print(f"EXPORTED {path} ({os.path.getsize(path)} bytes)")


def main():
    args = parse()
    kit.clear_scene()
    kit.load_model(args.model)
    meshes = kit.model_meshes()
    if not meshes:
        sys.exit("no mesh objects in model")
    ok = check_budget(meshes, args.size_class)
    if not ok:
        sys.exit(3)
    export(meshes, args.output)


main()
