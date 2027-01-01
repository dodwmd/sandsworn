"""Bake-cage clearance of the slab-works low poly in every wear state.

blender -b --factory-startup --python-exit-code 1 --python slab_works_clearance.py [-- verbose]
Two defects are reported. GAP: a face whose outward ray meets another face closer than the bake cage extrusion (0.035 tile),
so the cage of one face samples the other. CONTACT: a face with another part's surface within 2 mm behind it, a hidden contact
face that was not deleted. The door and the gantry carriage are checked in their damaged pose (their node transform). The underside of a moved vent or stack over its support (OPEN_WEDGES) is not reported. Prints CLEARANCE_OK, or one line per (part, other part) pair with the nearest distance and the face
count, and exits non-zero. `verbose` adds the face centre of every finding.
"""

import os
import sys

import bmesh
import bpy
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import slab_works_geo as geo
import structure_export as export

CAGE = 0.035
MIN_AREA = 0.002
SURFACE_OFFSET = 1e-4
CONTACT_REACH = 2e-3
ORDER = (100, 60, 25, 0)
OPEN_WEDGES = {("vent_0", "roof_1"), ("vent_1", "roof_1"), ("stack", "roof_2")}
VERBOSE = "verbose" in sys.argv


def combined(parts):
    mesh = export.merged_mesh(parts, "clearance_probe")
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.ensure_lookup_table()
    bpy.data.meshes.remove(mesh)
    return bm


def part_trees(parts):
    trees = {}
    for part in parts:
        part.bm.faces.ensure_lookup_table()
        trees[part.name] = BVHTree.FromBMesh(part.bm)
    return trees


def is_open_wedge(wear, own, other):
    """A moved part keeps its underside over its support, so the opening between them is the damage, not a cage defect."""
    return any({own, other} == {mover, support} and not geo.is_settled(mover, wear) for mover, support in OPEN_WEDGES)


def record(found, kind, wear, own, other, distance, centre):
    if is_open_wedge(wear, own, other):
        return
    entry = found.setdefault((kind, wear, own, other), [distance, 0, centre])
    entry[1] += 1
    if distance < entry[0]:
        entry[0], entry[2] = distance, centre


def gaps(parts, bm, wear, found):
    layer = bm.faces.layers.float["part"]
    tree = BVHTree.FromBMesh(bm)
    for face in bm.faces:
        if face.calc_area() < MIN_AREA:
            continue
        centre = face.calc_center_median()
        hit = tree.ray_cast(centre + face.normal * SURFACE_OFFSET, face.normal, CAGE)
        if hit[0] is not None:
            record(found, "GAP", wear, parts[int(round(face[layer]))].name, parts[int(round(bm.faces[hit[2]][layer]))].name, hit[3], centre)


def contacts(parts, bm, wear, found):
    layer = bm.faces.layers.float["part"]
    trees = part_trees(parts)
    for face in bm.faces:
        if face.calc_area() < MIN_AREA:
            continue
        own = parts[int(round(face[layer]))].name
        centre = face.calc_center_median()
        for name, tree in trees.items():
            if name == own:
                continue
            hit = tree.ray_cast(centre + face.normal * 1e-3, -face.normal, CONTACT_REACH)
            if hit[0] is not None:
                record(found, "CONTACT", wear, own, name, hit[3] - 1e-3, centre)


def findings(model, wear):
    parts, _ = model.build(False, wear)
    for part in parts:
        if part.node_matrix is not None:
            part.transform(part.node_matrix)
    bm = combined(parts)
    found = {}
    gaps(parts, bm, wear, found)
    contacts(parts, bm, wear, found)
    bm.free()
    return found


def main(model=geo):
    total = 0
    for wear in ORDER:
        for (kind, _, own, other), (distance, count, centre) in sorted(findings(model, wear).items()):
            total += 1
            where = f" at {[round(c, 3) for c in centre]}" if VERBOSE else ""
            print(f"{kind} wear={wear} {own} -> {other} nearest {distance:.4f} faces {count}{where}")
    print("CLEARANCE_OK" if not total else f"CLEARANCE_FAILED {total}")
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    main()
