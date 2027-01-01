"""Clearance of the ridge skiff low poly in every wear state: bake cage, hidden contact faces and the two beats.

blender -b --factory-startup --python-exit-code 1 --python ridge_skiff_clearance.py [-- verbose]
GAP: a face whose outward ray meets another face closer than the bake cage extrusion (0.035 tile), so the cage of one face
samples the other. CONTACT: a face with another part's surface within 2 mm behind it, a hidden contact face that was not
deleted. SWEEP: the sail turned +-12 degrees about the mast foot, and the barrel slid back 0.08 along its own axis, in the damaged
pose of each state, must not meet any other part (the barrel telescopes into its own mount, the sail hangs on its mast).
JOINTS lists the part pairs that are lashed or laced together by design: their surfaces overlap or meet in a seam, and no
other pair may.
Prints CLEARANCE_OK, or one line per finding, and exits non-zero.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
for path in (HERE, os.path.join(HERE, "..", "meridian")):
    sys.path.insert(0, path)
import ridge_skiff_geo as geo
import ridge_skiff_states as states

CAGE = 0.035
MIN_AREA = 0.002
SURFACE_OFFSET = 1e-4
CONTACT_REACH = 2e-3
SAIL_TRIM_DEGREES = 12
SAIL_STEP = 3
RECOIL = 0.08
JOINTS = {
    frozenset(pair) for pair in (
        ("hull", "runner_L"), ("hull", "runner_R"), ("float_L", "runner_L"), ("float_R", "runner_R"), ("mast", "sail"),
        ("mast", "hull"), ("mount", "hull"), ("barrel", "mount"), ("float_L", "hull"), ("float_R", "hull"), ("jib", "mast"), ("jib", "float_L"),
        ("sail", "hull"), ("stay", "mast"), ("stay", "sail"), ("stay", "float_R"), ("stay", "runner_R"), ("stay", "jib"),
    )
}
VERBOSE = "verbose" in sys.argv


def posed(parts, wear, extra=None):
    """Bmesh copies of the parts in their damaged pose; `extra` maps a part name to one more matrix applied first."""
    transforms = geo.node_transforms(parts, wear)
    out = {}
    for part in parts:
        bm = part.bm.copy()
        matrix = transforms.get(part.name, Matrix.Identity(4))
        if extra and part.name in extra:
            matrix = matrix @ extra[part.name]
        bmesh.ops.transform(bm, matrix=matrix, verts=bm.verts)
        out[part.name] = bm
    return out


def trees(bms):
    return {name: BVHTree.FromBMesh(bm) for name, bm in bms.items()}


def hits(tree_a, tree_b):
    return len(tree_a.overlap(tree_b))


def sweep_problems(parts, wear):
    problems = []
    names = {p.name for p in parts}
    by_name = {p.name: p for p in parts}
    for name, angles in (("sail", range(-SAIL_TRIM_DEGREES, SAIL_TRIM_DEGREES + 1, SAIL_STEP)), ("barrel", None)):
        if name not in names:
            continue
        steps = angles if angles is not None else [k / 4 * RECOIL for k in range(5)]
        for step in steps:
            extra = {name: sweep_matrix(by_name[name], step)}
            bms = posed(parts, wear, extra)
            tree = trees(bms)
            for other, other_tree in tree.items():
                if other != name and frozenset((name, other)) not in JOINTS and hits(tree[name], other_tree):
                    problems.append(f"SWEEP wear={wear} {name} at {step:+.3f} meets {other}")
            for bm in bms.values():
                bm.free()
    return problems


def sweep_matrix(part, step):
    pivot = Vector(part.pivot)
    if part.name == "sail":
        rotation = Matrix.Rotation(math.radians(step), 4, "Z")
        return Matrix.Translation(pivot) @ rotation @ Matrix.Translation(-pivot)
    return Matrix.Translation(V_BACK * step)


V_BACK = Vector((0.0, -1.0, 0.0))


def combined(parts, bms):
    bm = bmesh.new()
    for part in parts:
        tmp = bpy.data.meshes.new("tmp")
        bms[part.name].to_mesh(tmp)
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    bm.faces.ensure_lookup_table()
    return bm


def record(found, kind, wear, own, other, distance, centre):
    if frozenset((own, other)) in JOINTS:
        return
    entry_ = found.setdefault((kind, wear, own, other), [distance, 0, centre])
    entry_[1] += 1
    if distance < entry_[0]:
        entry_[0], entry_[2] = distance, centre


def cage_findings(parts, wear):
    bms = posed(parts, wear)
    bm = combined(parts, bms)
    part_trees = trees(bms)
    layer = bm.faces.layers.float["part"]
    whole = BVHTree.FromBMesh(bm)
    found = {}
    for face in bm.faces:
        if face.calc_area() < MIN_AREA:
            continue
        own = parts[int(round(face[layer]))].name
        centre = face.calc_center_median()
        hit = whole.ray_cast(centre + face.normal * SURFACE_OFFSET, face.normal, CAGE)
        if hit[0] is not None:
            record(found, "GAP", wear, own, parts[int(round(bm.faces[hit[2]][layer]))].name, hit[3], centre)
        for name, tree in part_trees.items():
            behind = tree.ray_cast(centre + face.normal * 1e-3, -face.normal, CONTACT_REACH) if name != own else (None,)
            if behind[0] is not None:
                record(found, "CONTACT", wear, own, name, behind[3] - 1e-3, centre)
    bm.free()
    for other in bms.values():
        other.free()
    return found


def main():
    total = 0
    for wear in states.ORDER:
        parts, _ = geo.build(False, wear)
        lines = [f"{kind} wear={w} {own} -> {other} nearest {d:.4f} faces {count}" + (f" at {[round(c, 3) for c in centre]}" if VERBOSE else "")
                 for (kind, w, own, other), (d, count, centre) in sorted(cage_findings(parts, wear).items())]
        lines += sweep_problems(parts, wear)
        total += len(lines)
        print("\n".join(lines))
    print("CLEARANCE_OK" if not total else f"CLEARANCE_FAILED {total}")
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    main()
