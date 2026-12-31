#!/usr/bin/env python3
"""Checks on the four exported lifter GLBs, in plain Python with numpy (no Blender).

nix-shell -p python3Packages.numpy --run "python3 assets/src/meridian/lifter_check.py public/models/meridian/units"

Anchors and pivots are compared against the real part geometry (tolerance 0.001), damage must only grow from one wear
state to the next (the STATE table and the part sets), vertex wear (G) must sit in each state's target band with the TEAM zone at least 0.10 lower, hinges and anchors must not belong to gone parts, leg hips must sit on the housing underside, and the
GLB contract (one material, COLOR_0 only, three 512 px maps, triangle cap, flier envelope, +Y forward) must hold.
Prints CHECK_PASS and exits 0, or one FAIL line per problem and exits 1.
"""

import os
import struct
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lifter_states as states
import lifter_wear as wearing
from compare_glb import accessor, read_glb, world_matrices

FILES = {100: "lifter.glb", 60: "lifter-wear60.glb", 25: "lifter-wear25.glb", 0: "lifter-wreck.glb"}
TOLERANCE = 0.001
TRI_CAP = 1500
MAP_SIZE = 512
ENVELOPE = {"width": (1.7, 1.9), "length": (1.3, 1.5), "height": (0.40, 0.55)}
STRUT_RADIUS = 0.02
ALLOWED_NEW_PARTS = {"frame_ribs", "debris"}
ANCHOR_OWNER = {"anchor_exhaust_L": "stack", "anchor_exhaust_R": "stack", "smoke_housing": "duct_FL",
                "smoke_spine": "elytron_mid", "smoke_stern": "stern"}
TAGS = ("FL", "FR", "BL", "BR")


def to_blender(points):
    """glTF (x, y up, -z forward) to the source space (x, y forward, z up)."""
    return np.c_[points[:, 0], -points[:, 2], points[:, 1]]


class Model:
    def __init__(self, path):
        self.path = path
        self.doc, self.bin = read_glb(path)
        matrices = world_matrices(self.doc)
        self.parts, self.anchors, self.tris = {}, {}, 0
        for index, node in enumerate(self.doc["nodes"]):
            name = node["name"]
            origin = to_blender(matrices[index][:3, 3][None, :])[0]
            if "mesh" in node:
                self.parts[name.removeprefix("lifter_")] = self.read_part(node, matrices[index], origin)
            else:
                self.anchors[name] = origin

    def read_part(self, node, matrix, origin):
        prim = self.doc["meshes"][node["mesh"]]["primitives"][0]
        pos = accessor(self.doc, self.bin, prim["attributes"]["POSITION"]).astype(np.float64)
        world = to_blender((np.c_[pos, np.ones(len(pos))] @ matrix.T)[:, :3])
        colour = accessor(self.doc, self.bin, prim["attributes"]["COLOR_0"]).astype(np.float64)
        if self.doc["accessors"][prim["attributes"]["COLOR_0"]].get("normalized"):
            colour = colour / np.iinfo(accessor(self.doc, self.bin, prim["attributes"]["COLOR_0"]).dtype).max
        self.tris += self.doc["accessors"][prim["indices"]]["count"] // 3
        return {"pivot": origin, "verts": np.unique(np.round(world, 6), axis=0), "world": world, "colour": colour}


def planar(points):
    centred = points - points.mean(axis=0)
    return np.linalg.svd(centred, compute_uv=False)[-1] < 1e-3


def ring_through(verts, anchor):
    """A planar group of at least 3 vertices equidistant from `anchor` whose centroid is `anchor`."""
    dist = np.linalg.norm(verts - anchor, axis=1)
    for d in np.unique(np.round(dist[dist < 0.4], 3)):
        group = verts[np.abs(dist - d) < 0.0005]
        if len(group) >= 3 and planar(group) and np.linalg.norm(group.mean(axis=0) - anchor) < TOLERANCE:
            return True
    return False


def axis_distance(verts, pivot):
    """Smallest distance from `pivot` to the axis of any ring of vertices equidistant from the pivot's neighbourhood."""
    best = np.inf
    dist = np.linalg.norm(verts - pivot, axis=1)
    for d in np.unique(np.round(dist[dist < 0.1], 3)):
        group = verts[np.abs(dist - d) < 0.002]
        if len(group) >= 6 and planar(group):
            centre = group.mean(axis=0)
            normal = np.linalg.svd(group - centre)[2][-1]
            offset = pivot - centre
            best = min(best, np.linalg.norm(offset - offset.dot(normal) * normal))
    return best


def top_face(verts):
    return verts[np.argsort(verts[:, 2])[-4:]]


def on_face(face, point):
    centre = face.mean(axis=0)
    normal = np.linalg.svd(face - centre)[2][-1]
    if abs((point - centre).dot(normal)) > TOLERANCE:
        return False
    flat = point - (point - centre).dot(normal) * normal
    basis = np.linalg.svd(face - centre)[2][:2]
    coords, corners = basis @ (flat - centre), (face - centre) @ basis.T
    return bool(np.all(np.abs(coords) <= np.abs(corners).max(axis=0) + TOLERANCE))


def check_anchors(model):
    problems = []
    for name, point in model.anchors.items():
        owner = ANCHOR_OWNER.get(name) or "duct_" + name.rsplit("_", 1)[1]
        if owner not in model.parts:
            problems.append(f"{name}: owner {owner} missing")
        elif not ring_through(model.parts[owner]["verts"], point):
            problems.append(f"{name}: not on the geometry of {owner}")
    return problems


def check_pivots(model):
    problems = []
    for name, part in model.parts.items():
        kind = name.split("_")[0]
        if name == "debris":
            continue
        if kind == "rotor" and axis_distance(part["verts"], part["pivot"]) > TOLERANCE:
            problems.append(f"{name}: pivot off the hub axis")
        elif kind == "leg" and not ring_through(part["verts"], part["pivot"]):
            problems.append(f"{name}: pivot not at the top of the strut")
        elif kind == "hook":
            cradle = "cradle_L" if name.endswith(("FL", "BL")) else "cradle_R"
            if cradle not in model.parts or not on_face(top_face(model.parts[cradle]["verts"]), part["pivot"]):
                problems.append(f"{name}: pivot not on the {cradle} rail")
        elif kind not in ("rotor", "leg") and not inside(part["verts"], part["pivot"]):
            problems.append(f"{name}: pivot outside the part")
    return problems


def inside(verts, point):
    return bool(np.all(point >= verts.min(axis=0) - TOLERANCE) and np.all(point <= verts.max(axis=0) + TOLERANCE))


def check_part_sets(models):
    problems = []
    for older, newer in zip(states.ORDER, states.ORDER[1:]):
        added = set(models[newer].parts) - set(models[older].parts) - ALLOWED_NEW_PARTS
        if added:
            problems.append(f"{older}->{newer}: parts came back {sorted(added)}")
    return problems


def check_wear(model, wear):
    colours = np.vstack([p["colour"] for p in model.parts.values()])
    team = colours[:, 0] > 0.5
    plain, marked = colours[~team, 1], colours[team, 1]
    low, high = wearing.BANDS[wear]
    drop = plain.mean() - marked.mean()
    print(f"WEAR_G wear={wear} non_team mean={plain.mean():.3f} p10={np.percentile(plain, 10):.3f} "
          f"p90={np.percentile(plain, 90):.3f} team mean={marked.mean():.3f} drop={drop:.3f}")
    problems = []
    if not low <= plain.mean() <= high:
        problems.append(f"non-TEAM G mean {plain.mean():.3f} outside {(low, high)}")
    if drop < wearing.TEAM_DROP_MIN:
        problems.append(f"TEAM G is only {drop:.3f} below the rest, need {wearing.TEAM_DROP_MIN}")
    return problems, plain.mean()


def underside(duct):
    """Centre, unit normal and xy extent of the housing underside (its lowest 24 vertices)."""
    verts = duct["verts"][np.argsort(duct["verts"][:, 2])[:24]]
    centre = verts.mean(axis=0)
    return centre, np.linalg.svd(verts - centre)[2][-1], verts


def check_legs(model):
    """Every hip sits on the underside of its housing and no strut climbs into the housing."""
    problems = []
    for name, leg in model.parts.items():
        if not name.startswith("leg_"):
            continue
        duct = model.parts.get("duct_" + name.split("_")[1])
        if duct is None:
            problems.append(f"{name}: housing is gone but the leg stays")
            continue
        centre, normal, verts = underside(duct)
        hip = leg["pivot"]
        if abs((hip - centre).dot(normal)) > TOLERANCE or np.any(hip[:2] < verts[:, :2].min(axis=0)) or np.any(hip[:2] > verts[:, :2].max(axis=0)):
            problems.append(f"{name}: hip is not on the housing underside")
        above = ((leg["verts"] - centre) @ normal * -np.sign(normal[2])).min()
        if above < -STRUT_RADIUS:
            problems.append(f"{name}: strut climbs {-above:.3f} into the housing")
    return problems


def check_dead_data(model, wear):
    """Hinge entries for gone parts and downwash anchors of rotors without blades are not allowed."""
    st = states.STATE[wear]
    problems = [f"hinge entry for gone part {p}" for p in st.get("hinge", {}) if p in st.get("gone", ())]
    for tag in TAGS:
        bladeless = f"rotor_{tag}" not in model.parts or len(st.get("missing", {}).get(tag, ())) >= 3
        if bladeless and f"anchor_downwash_{tag}" in model.anchors:
            problems.append(f"downwash anchor on {tag} without blades")
    return problems


def png_size(blob):
    return struct.unpack(">II", blob[16:24])


def check_contract(model):
    doc, problems = model.doc, []
    if len(doc["materials"]) != 1:
        problems.append("not exactly one material")
    for mesh in doc["meshes"]:
        extra = set(mesh["primitives"][0]["attributes"]) - {"POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"}
        if extra:
            problems.append(f"{mesh['name']}: extra attributes {sorted(extra)}")
    sizes = [png_size(model.bin[v["byteOffset"]:v["byteOffset"] + v["byteLength"]])
             for v in (doc["bufferViews"][i["bufferView"]] for i in doc["images"])]
    if len(sizes) != 3 or any(s != (MAP_SIZE, MAP_SIZE) for s in sizes):
        problems.append(f"maps are {sizes}")
    if model.tris > TRI_CAP:
        problems.append(f"{model.tris} triangles")
    return problems + check_envelope(model)


def check_envelope(model):
    verts = np.vstack([p["verts"] for p in model.parts.values()])
    size = verts.max(axis=0) - verts.min(axis=0)
    got = {"width": size[0], "length": size[1], "height": size[2]}
    problems = [f"{k} {v:.3f} outside {ENVELOPE[k]}" for k, v in got.items() if not ENVELOPE[k][0] <= v <= ENVELOPE[k][1]]
    if abs(verts[:, 2].min()) > TOLERANCE:
        problems.append(f"base at z {verts[:, 2].min():.4f}")
    if model.parts["prow"]["verts"][:, 1].mean() < model.parts["stern"]["verts"][:, 1].mean():
        problems.append("prow is not toward +Y")
    return problems


def main(folder):
    problems = [f"STATE table: {p}" for p in states.regressions()]
    models = {w: Model(os.path.join(folder, f)) for w, f in FILES.items()}
    means = []
    for wear, model in models.items():
        found = check_anchors(model) + check_pivots(model) + check_legs(model) + check_dead_data(model, wear) + check_contract(model)
        wear_problems, mean = check_wear(model, wear)
        means.append(mean)
        problems += [f"wear {wear}: {p}" for p in found + wear_problems]
        print(f"MODEL wear={wear} parts={len(model.parts)} anchors={len(model.anchors)} tris={model.tris}")
    problems += check_part_sets(models)
    if means != sorted(means):
        problems.append(f"G does not rise with damage: {means}")
    print("\n".join("FAIL " + p for p in problems) or "CHECK_PASS")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "public/models/meridian/units"))
