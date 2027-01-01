#!/usr/bin/env python3
"""Check the committed boulder GLBs and the destruction clip against the chapter 01 1c contract.

nix-shell -p python3Packages.numpy --run "python3 assets/src/world/boulder_check.py public/models/world/props"
Reads the files only (no Blender). Prints one `PASS`, `FAIL` or `INFO` line per check and exits 1 on any FAIL.
"""

import json
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
sys.path.insert(0, HERE)
import boulder_clip as clip
from compare_glb import accessor, read_glb, world_matrices

TRIANGLES = {"intact": 450, "cracked": 560, "destruction": 300}
STANDING_NODES = {"boulder_body", "boulder_pedestal", "boulder_cap", "boulder_shoulder", "boulder_foot_pile"}
ANCHORS = {"anchor_blast", "anchor_dust"}
CHUNK_NODES = {f"boulder_chunk_{i}" for i in range(1, 6)}
ENVELOPE_XY, HEIGHT_RANGE = (0.95, 1.0001), (1.0, 1.2)
TEXTURE_SIZE = 512
EPS = 1e-3
failures = []


def report(ok, message):
    print(("PASS " if ok else "FAIL ") + message)
    if not ok:
        failures.append(message)


class Glb:
    def __init__(self, path):
        self.document, self.binary = read_glb(path)
        self.nodes = self.document["nodes"]
        self.by_name = {node["name"]: i for i, node in enumerate(self.nodes)}
        self.world = world_matrices(self.document)
        self.parent = {child: i for i, node in enumerate(self.nodes) for child in node.get("children", [])}

    def local_points(self, name):
        node = self.nodes[self.by_name[name]]
        if "mesh" not in node:
            return np.zeros((0, 3))
        prims = self.document["meshes"][node["mesh"]]["primitives"]
        return np.vstack([accessor(self.document, self.binary, p["attributes"]["POSITION"]).astype(float) for p in prims])

    def world_points(self, name):
        local = self.local_points(name)
        return (np.c_[local, np.ones(len(local))] @ self.world[self.by_name[name]].T)[:, :3]

    def triangles(self):
        total = 0
        for node in self.nodes:
            if "mesh" in node:
                for p in self.document["meshes"][node["mesh"]]["primitives"]:
                    total += self.document["accessors"][p["indices"]]["count"] // 3
        return total

    def image_sizes(self):
        sizes = []
        for image in self.document.get("images", []):
            view = self.document["bufferViews"][image["bufferView"]]
            start = view.get("byteOffset", 0)
            sizes.append(struct.unpack(">II", self.binary[start + 16 : start + 24]))
        return sizes

    def normalised(self, index):
        values = accessor(self.document, self.binary, index)
        return values.astype(float) / (np.iinfo(values.dtype).max if values.dtype.kind == "u" else 1.0)

    def colours(self):
        """(COLOR_0 in 0..1, world positions) per primitive."""
        out = []
        for index, node in enumerate(self.nodes):
            if "mesh" in node:
                for p in self.document["meshes"][node["mesh"]]["primitives"]:
                    local = accessor(self.document, self.binary, p["attributes"]["POSITION"]).astype(float)
                    world = (np.c_[local, np.ones(len(local))] @ self.world[index].T)[:, :3]
                    out.append((self.normalised(p["attributes"]["COLOR_0"]), world))
        return out


def check_common(glb, state):
    report(glb.triangles() == TRIANGLES[state], f"{state}: triangles {glb.triangles()} == {TRIANGLES[state]}")
    report(len(glb.document["materials"]) == 1, f"{state}: one material")
    report(len(glb.document["images"]) == 3 and all(s == (TEXTURE_SIZE, TEXTURE_SIZE) for s in glb.image_sizes()),
           f"{state}: three 512 px images {glb.image_sizes()}")
    mat = glb.document["materials"][0]["pbrMetallicRoughness"]
    occlusion = glb.document["materials"][0].get("occlusionTexture", {}).get("index")
    report(occlusion is not None and occlusion == mat.get("metallicRoughnessTexture", {}).get("index"),
           f"{state}: occlusion and metallicRoughness share one image")
    lowest = min(glb.world_points(n)[:, 1].min() for n in glb.by_name if glb.local_points(n).size)
    report(abs(lowest) < EPS, f"{state}: base at ground (lowest y {lowest:.4f})")
    check_colours(glb, state)


def check_colours(glb, state):
    reds = np.concatenate([c[:, 0] for c, _ in glb.colours()])
    blues = np.concatenate([c[:, 2] for c, _ in glb.colours()])
    wear = np.concatenate([c[:, 1] for c, _ in glb.colours()])
    heights = np.concatenate([p[:, 1] for _, p in glb.colours()])
    report(reds.max() == 0 and blues.max() == 0, f"{state}: COLOR_0 R = 0 (neutral) and B = 0")
    report(0.45 <= wear.min() and wear.max() <= 0.85, f"{state}: wear G in 0.45..0.85 ({wear.min():.2f}..{wear.max():.2f})")
    report(np.corrcoef(wear, heights)[0, 1] > 0.6, f"{state}: wear G rises with height")


def span(points):
    return points.max(axis=0) - points.min(axis=0)


def check_pivots(glb, names, state):
    for name in sorted(names):
        points = glb.local_points(name)
        centre = (points.max(axis=0) + points.min(axis=0)) / 2
        report(np.abs(centre).max() < EPS, f"{state}: {name} pivot at its centre (offset {np.abs(centre).max():.4f})")


def check_standing(glb, state):
    names = set(glb.by_name)
    expected = STANDING_NODES | ANCHORS | ({"boulder_chunk_shifted"} if state == "cracked" else set())
    report(names == expected, f"{state}: node set {sorted(names ^ expected) or 'matches'}")
    body = glb.by_name["boulder_body"]
    report("boulder_body" in names and body not in glb.parent, f"{state}: body is the root")
    report(all(glb.parent.get(glb.by_name[n]) == body for n in expected - {"boulder_body"}), f"{state}: every other node hangs from the body")
    report(np.abs(glb.nodes[body].get("translation", [0, 0, 0])).max() < EPS, f"{state}: body pivot at the tile centre on the ground")
    check_pivots(glb, expected - {"boulder_body"} - ANCHORS, state)
    allpts = np.vstack([glb.world_points(n) for n in names if glb.local_points(n).size])
    size = span(allpts)
    report(ENVELOPE_XY[0] <= size[0] <= ENVELOPE_XY[1] and ENVELOPE_XY[0] <= size[2] <= ENVELOPE_XY[1],
           f"{state}: footprint {size[0]:.3f} x {size[2]:.3f} inside 1 x 1 (0.95..1.0)")
    report(HEIGHT_RANGE[0] <= size[1] <= HEIGHT_RANGE[1], f"{state}: height {size[1]:.3f} in 1.0..1.2")
    widths = {n: span(glb.world_points(n)) for n in ("boulder_pedestal", "boulder_cap", "boulder_foot_pile")}
    report(0.76 <= widths["boulder_pedestal"][[0, 2]].max() <= 0.86, f"{state}: pedestal about 0.8 wide ({widths['boulder_pedestal'][[0, 2]].max():.3f})")
    report(0.96 <= widths["boulder_cap"][[0, 2]].max() <= 1.0, f"{state}: cap 0.96..1.0 wide ({widths['boulder_cap'][[0, 2]].max():.3f})")
    report(0.88 <= widths["boulder_foot_pile"][[0, 2]].max() <= 0.96, f"{state}: foot pile reaches about 0.9 ({widths['boulder_foot_pile'][[0, 2]].max():.3f})")
    report(widths["boulder_cap"][[0, 2]].max() > widths["boulder_pedestal"][[0, 2]].max() * 1.17, f"{state}: pedestal 17 percent or more narrower than the cap")


def check_destruction(glb):
    state = "destruction"
    names = set(glb.by_name)
    report(names == CHUNK_NODES, f"{state}: node set is chunk_1..chunk_5 ({sorted(names ^ CHUNK_NODES) or 'matches'})")
    report(all(n not in glb.parent for n in glb.by_name.values()), f"{state}: chunks are root nodes")
    check_pivots(glb, CHUNK_NODES, state)
    for name in sorted(CHUNK_NODES):
        size = span(glb.local_points(name))
        ok = 0.15 <= max(size[0], size[2]) <= 0.4 and size[1] < 0.25
        report(ok, f"{state}: {name} {size[0]:.2f} x {size[2]:.2f} wide, {size[1]:.2f} tall")
    ground = sorted(glb.world_points(n)[:, 1].min() for n in CHUNK_NODES)
    report(abs(ground[0]) < EPS and ground[1] > 0.05, f"{state}: exactly the lowest chunk on the ground ({ground[0]:.4f}, next {ground[1]:.3f})")
    points = np.vstack([glb.world_points(n) for n in CHUNK_NODES])
    report(np.abs(points[:, [0, 2]]).max() <= 0.5 and points[:, 1].max() <= 1.2, f"{state}: chunks start inside the intact volume")


def check_states(intact, cracked):
    report(set(intact.by_name) <= set(cracked.by_name), "cracked keeps every intact node (no lost part)")
    for name in ("boulder_pedestal", "boulder_shoulder"):
        a, b = intact.world_points(name), cracked.world_points(name)
        report(a.min(axis=0).tolist() == b.min(axis=0).tolist() or np.abs(a.min(axis=0) - b.min(axis=0)).max() < EPS,
               f"cracked: {name} keeps its extent")
    a, b = intact.world_points("boulder_foot_pile"), cracked.world_points("boulder_foot_pile")
    report(b.min(axis=0).max() <= a.min(axis=0).max() + EPS and len(b) > len(a), "cracked: foot pile only gains stones")
    shifted = cracked.world_points("boulder_chunk_shifted")
    report(shifted[:, 1].min() < cracked.world_points("boulder_body")[:, 1].max(), "cracked: chunk_shifted sits on the mass")


def apply(frame, local, rest):
    """Chunk vertices (local glTF axes) at a clip frame; `rest` is the node translation."""
    rotated = clip.rotate(local, np.array(frame["rotation"]))
    return rotated * frame["scale"][0] + rest + np.array(frame["translation"])


def clip_frame(document, node, k):
    block = document["destruction"]
    return {key: block[key][node][k] for key in ("rotation", "translation", "scale")}


def touchdown(clearance):
    """Index of the first frame back on the ground after the throw, or None."""
    airborne = next((k for k, c in enumerate(clearance) if c > EPS), None)
    if airborne is None:
        return None
    return next((k for k in range(airborne, len(clearance)) if clearance[k] < EPS), None)


def check_clip_shape(document, glb):
    block = document["destruction"]
    report(document["format"] == "sandsworn-figure-clip/1" and document["id"] == "boulder-destruction", "clip: format and id")
    report(8 <= block["frames"] <= 12 and len(block["times"]) == block["frames"], f"clip: {block['frames']} frames, one time each")
    report(block["loop"].startswith("none") and block["times"][0] == 0.0 and block["times"] == sorted(block["times"]), "clip: loop free, times start at 0 and rise")
    report(1.8 <= block["times"][-1] <= block["duration"] == 2.0, "clip: last frame at 1.8 s or later, inside the 2.0 s duration")
    nodes = set(block["rotation"]) | set(block["translation"]) | set(block["scale"])
    report(nodes == CHUNK_NODES and nodes <= set(glb.by_name), "clip: channels drive exactly the GLB chunk nodes")
    report(all(len(block[c][n]) == block["frames"] for c in ("rotation", "translation", "scale") for n in nodes), "clip: every channel has one entry per frame")
    norms = [np.linalg.norm(q) for qs in block["rotation"].values() for q in qs]
    report(max(abs(n - 1) for n in norms) < 1e-4, "clip: rotation deltas are unit quaternions")
    report(block["beats"] == clip.BEATS and block["times"] == clip.TIMES, "clip: beats and times match boulder_clip.py")


def check_chunk_motion(document, glb, node):
    block = document["destruction"]
    local, rest = glb.local_points(node), np.array(glb.nodes[glb.by_name[node]]["translation"])
    frames = [clip_frame(document, node, k) for k in range(block["frames"])]
    placed = [apply(f, local, rest) for f in frames]
    times = block["times"]
    clearance = [p[:, 1].min() for p in placed]
    travel = max(np.hypot(*np.array(f["translation"])[[0, 2]]) for f in frames)
    landing = touchdown(clearance)
    report(np.abs(placed[0] - (local + rest)).max() < EPS and frames[0]["scale"] == [1.0, 1.0, 1.0], f"clip: {node} frame 0 is the GLB start pose")
    report(0.49 <= travel <= 1.21, f"clip: {node} thrown {travel:.2f} tiles (0.5..1.2)")
    report(min(c for t, c in zip(times, clearance) if t <= 1.0) > -EPS, f"clip: {node} never below the ground before the sink")
    bounce = [c for t, c in zip(times, clearance) if landing is not None and times[landing] < t <= 1.0]
    report(landing is not None and max(bounce, default=0.0) <= 0.1 + EPS and 0.3 <= times[landing] <= 1.0,
           f"clip: {node} lands at {times[landing] if landing is not None else None} s and bounces at most 0.1 tile")
    end = placed[-1]
    report(np.ptp(end, axis=0).max() < EPS and end[:, 1].max() < 0.03, f"clip: {node} ends at scale 0 on the ground (flat rock tile)")


def check_clip_motion(document, glb):
    for node in sorted(CHUNK_NODES):
        check_chunk_motion(document, glb, node)


def main():
    directory = sys.argv[1]
    glbs = {state: Glb(os.path.join(directory, f"boulder-{state}.glb")) for state in TRIANGLES}
    for state, glb in glbs.items():
        check_common(glb, state)
    check_standing(glbs["intact"], "intact")
    check_standing(glbs["cracked"], "cracked")
    check_destruction(glbs["destruction"])
    check_states(glbs["intact"], glbs["cracked"])
    with open(os.path.join(directory, "boulder-destruction-anim.json")) as handle:
        document = json.load(handle)
    check_clip_shape(document, glbs["destruction"])
    check_clip_motion(document, glbs["destruction"])
    print(f"CHECK {'FAIL' if failures else 'PASS'} failures={len(failures)}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
