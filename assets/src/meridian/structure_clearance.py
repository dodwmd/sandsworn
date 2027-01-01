"""Bake-cage clearance of a structure low poly in every wear state (the check behind every structure's *_clearance.py).

GAP: a face whose outward ray meets another face closer than the bake cage extrusion (0.035 tile), so the cage of one face
samples the other. CONTACT: a face with another part's surface within 2 mm behind it, a hidden contact face that was not
deleted. Animated parts are checked in their damaged pose (their node transform). A finding the model declares designed
(`model.is_designed_finding(wear, parts, (kind, own, other, centre))`, see structure_pose.is_hinge_wedge) is not recorded;
every other finding is. Prints CLEARANCE_OK, or one line per (part, other part) pair with the nearest distance and the face
count, and exits non-zero. `verbose` adds the face centre of every finding.
"""

import sys

import bmesh
import bpy
from mathutils.bvhtree import BVHTree

import structure_export as export

CAGE = 0.035
MIN_AREA = 0.002
SURFACE_OFFSET = 1e-4
CONTACT_REACH = 2e-3
ORDER = (100, 60, 25, 0)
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


class Findings:
    """Findings of one wear state by (kind, wear, part, other part): nearest distance, face count and centre of the nearest."""

    def __init__(self, wear, designed):
        self.wear, self.designed, self.entries = wear, designed, {}

    def add(self, kind, own, other, distance, centre):
        if self.designed((kind, own, other, centre)):
            return
        entry = self.entries.setdefault((kind, self.wear, own, other), [distance, 0, centre])
        entry[1] += 1
        if distance < entry[0]:
            entry[0], entry[2] = distance, centre


def gaps(parts, bm, found):
    layer = bm.faces.layers.float["part"]
    tree = BVHTree.FromBMesh(bm)
    for face in bm.faces:
        if face.calc_area() < MIN_AREA:
            continue
        centre = face.calc_center_median()
        hit = tree.ray_cast(centre + face.normal * SURFACE_OFFSET, face.normal, CAGE)
        if hit[0] is not None:
            found.add("GAP", parts[int(round(face[layer]))].name, parts[int(round(bm.faces[hit[2]][layer]))].name, hit[3], centre)


def contacts(parts, bm, found):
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
                found.add("CONTACT", own, name, hit[3] - 1e-3, centre)


def never_designed(_finding):
    return False


def part_findings(parts, wear, designed=never_designed):
    for part in parts:
        if part.node_matrix is not None:
            part.transform(part.node_matrix)
    bm = combined(parts)
    found = Findings(wear, designed)
    gaps(parts, bm, found)
    contacts(parts, bm, found)
    bm.free()
    return found.entries


def findings(model, wear):
    parts, _ = model.build(False, wear)
    by_name = {part.name: part for part in parts}
    return part_findings(parts, wear, lambda finding: model.is_designed_finding(wear, by_name, finding))


def report(model):
    total = 0
    for wear in ORDER:
        for (kind, _, own, other), (distance, count, centre) in sorted(findings(model, wear).items()):
            total += 1
            where = f" at {[round(c, 3) for c in centre]}" if VERBOSE else ""
            print(f"{kind} wear={wear} {own} -> {other} nearest {distance:.4f} faces {count}{where}")
    return total


def main(model):
    total = report(model)
    print("CLEARANCE_OK" if not total else f"CLEARANCE_FAILED {total}")
    sys.exit(1 if total else 0)
