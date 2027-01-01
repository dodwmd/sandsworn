#!/usr/bin/env python3
"""Check the committed boulder GLBs and the destruction clip against the chapter 01 1c contract.

nix-shell -p python3Packages.numpy --run "python3 assets/src/world/boulder_check.py public/models/world/props"
Reads the files only (no Blender). Prints one `PASS`, `FAIL` or `INFO` line per check and exits 1 on any FAIL.
"""

import json
import math
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
sys.path.insert(0, HERE)
import boulder_clip as clip
import slab_works_seal as seal
from boulder_open_edges import open_edge_problems
from compare_glb import accessor, read_glb, world_matrices

TRIANGLE_LIMITS = {"intact": 600, "cracked": 600, "destruction": 300}
STANDING_NODES = {"boulder_body", "boulder_pedestal", "boulder_cap", "boulder_shoulder", "boulder_foot_pile"}
MASS_NODES = {"boulder_body", "boulder_pedestal", "boulder_cap", "boulder_chunk_shifted"}
ANCHORS = {"anchor_blast", "anchor_dust"}
CHUNK_NODES = {f"boulder_chunk_{i}" for i in range(1, 6)}
ENVELOPE_XY, HEIGHT_RANGE = (0.95, 1.0001), (1.0, 1.2)
TEXTURE_SIZE = 512
ROCK_WEAR_FLOOR, FRESH_WEAR_CEILING = 0.3, 0.2
SPLIT_DEGREES = (292.5, 337.5)
SLIP = 0.05
MIN_CHUNK_VOLUME = 0.05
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

    def world_triangles(self, names=None):
        """The triangles of the named nodes (all by default) in world space and source axes (x, y, z up), (n, 3, 3)."""
        convert = np.array([[1.0, 0, 0], [0, 0, -1.0], [0, 1.0, 0]])
        soup = []
        for index, node in enumerate(self.nodes):
            listed = "mesh" in node and (names is None or node["name"] in names)
            for prim in self.document["meshes"][node["mesh"]]["primitives"] if listed else []:
                local = accessor(self.document, self.binary, prim["attributes"]["POSITION"]).astype(float)
                world = (np.c_[local, np.ones(len(local))] @ self.world[index].T)[:, :3] @ convert.T
                corners = accessor(self.document, self.binary, prim["indices"]).astype(int).reshape(-1, 3)
                soup.append(world[corners])
        return np.concatenate(soup) if soup else np.zeros((0, 3, 3))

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
    report(glb.triangles() <= TRIANGLE_LIMITS[state], f"{state}: triangles {glb.triangles()} <= {TRIANGLE_LIMITS[state]}")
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
    problems = seal.seal_problems(glb.world_triangles())
    report(not problems, f"{state}: no ray from the RTS camera sees the inside ({problems[:2] or 'sealed'})")
    mass = glb.world_triangles(MASS_NODES & set(glb.by_name))
    holes = open_edge_problems(glb.world_triangles(), mass)
    report(not holes, f"{state}: every open edge above the ground is inside the mass ({holes[:2] or 'none'})")


def check_colours(glb, state):
    reds = np.concatenate([c[:, 0] for c, _ in glb.colours()])
    blues = np.concatenate([c[:, 2] for c, _ in glb.colours()])
    wear = np.concatenate([c[:, 1] for c, _ in glb.colours()])
    heights = np.concatenate([p[:, 1] for _, p in glb.colours()])
    rock = wear >= ROCK_WEAR_FLOOR
    report(reds.max() == 0 and blues.max() == 0, f"{state}: COLOR_0 R = 0 (neutral) and B = 0")
    report(0.45 <= wear[rock].min() and wear.max() <= 0.85, f"{state}: rock wear G in 0.45..0.85 ({wear[rock].min():.2f}..{wear.max():.2f})")
    report(np.corrcoef(wear[rock], heights[rock])[0, 1] > 0.6, f"{state}: rock wear G rises with height")
    fresh_share = float((~rock).mean())
    report((fresh_share == 0) == (state == "intact"), f"{state}: fresh break faces have low wear G (share of corners {fresh_share:.2f}, max {wear[~rock].max() if fresh_share else 0:.2f})")
    report(fresh_share == 0 or wear[~rock].max() <= FRESH_WEAR_CEILING, f"{state}: break-face wear G at most {FRESH_WEAR_CEILING}")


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


def volume(triangles):
    """Volume enclosed by a closed triangle mesh with outward winding (divergence theorem)."""
    return abs(float(np.einsum("ij,ij->i", triangles[:, 0], np.cross(triangles[:, 1], triangles[:, 2])).sum())) / 6


def check_destruction(glb, cracked):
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
    check_chunk_volume(glb, state)
    check_break_faces(glb, state)
    check_split_piece(glb, cracked)


def check_chunk_volume(glb, state):
    total = sum(volume(glb.world_triangles({n})) for n in CHUNK_NODES)
    report(total >= MIN_CHUNK_VOLUME, f"{state}: chunk volume {total:.3f} tile^3 >= {MIN_CHUNK_VOLUME} (the size caps allow about 0.1)")


def fresh_triangle_share(glb, node):
    """Share of the node's triangles whose corners all have a low wear G (fresh break faces)."""
    share = []
    for prim in glb.document["meshes"][glb.nodes[glb.by_name[node]]["mesh"]]["primitives"]:
        wear = glb.normalised(prim["attributes"]["COLOR_0"])[:, 1]
        corners = accessor(glb.document, glb.binary, prim["indices"]).astype(int).reshape(-1, 3)
        share += list((wear[corners] < ROCK_WEAR_FLOOR).all(axis=1))
    return float(np.mean(share))


def check_break_faces(glb, state):
    for name in sorted(CHUNK_NODES):
        share = fresh_triangle_share(glb, name)
        report(0.15 <= share <= 0.9, f"{state}: {name} {share:.0%} fresh break faces (15 to 90 percent, the rest weathered rock)")


def azimuth(point):
    """Degrees counter-clockwise from east, seen from above (glTF x, z to source x, y)."""
    return math.degrees(math.atan2(-point[2], point[0])) % 360


def check_split_piece(destruction, cracked):
    piece = destruction.world_points("boulder_chunk_1")
    mid = piece.mean(axis=0)
    shifted = cracked.world_points("boulder_chunk_shifted")
    inside = SPLIT_DEGREES[0] <= azimuth(mid) <= SPLIT_DEGREES[1]
    within = shifted[:, 1].min() - EPS <= piece[:, 1].min() and piece[:, 1].max() <= shifted[:, 1].max() + EPS
    report(inside and within, f"destruction: chunk_1 lies in the split sector of the cracked boulder (azimuth {azimuth(mid):.0f}, y {piece[:, 1].min():.2f}..{piece[:, 1].max():.2f})")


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
    check_slip(cracked)


def check_slip(cracked):
    """The lowest point of chunk_shifted is on the axis of the split; the bed floor has its centre on the same axis at z 0.30."""
    chunk, pedestal = cracked.world_points("boulder_chunk_shifted"), cracked.world_points("boulder_pedestal")
    floor = pedestal[np.hypot(pedestal[:, 0], pedestal[:, 2]) < EPS][0]
    offset = chunk[np.argmin(chunk[:, 1])] - floor
    report(abs(np.linalg.norm(offset) - SLIP) < 0.005 and offset[1] < 0 and SPLIT_DEGREES[0] <= azimuth(offset) <= SPLIT_DEGREES[1],
           f"cracked: chunk_shifted slipped {np.linalg.norm(offset):.3f} tile off its bed (down {-offset[1]:.3f}, out toward azimuth {azimuth(offset):.0f})")


def apply(frame, local, rest):
    """Chunk vertices (local glTF axes) at a clip frame; `rest` is the node translation."""
    rotated = clip.rotate(local, np.array(frame["rotation"]))
    return rotated * frame["scale"][0] + rest + np.array(frame["translation"])


def clip_frame(document, node, k):
    block = document["clips"]["destruction"]
    return {key: block[key][node][k] for key in ("rotation", "translation", "scale")}


def touchdown(clearance):
    """Index of the first frame back on the ground after the throw, or None."""
    airborne = next((k for k, c in enumerate(clearance) if c > EPS), None)
    if airborne is None:
        return None
    return next((k for k in range(airborne, len(clearance)) if clearance[k] < EPS), None)


def check_clip_shape(document, glb):
    block = document["clips"]["destruction"]
    report(document["format"] == clip.FORMAT and document["id"] == "boulder-destruction", "clip: format and id")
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
    block = document["clips"]["destruction"]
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


def frame_at(times, moment):
    return min(range(len(times)), key=lambda k: abs(times[k] - moment))


def ground_point(frame):
    return np.array(frame["translation"])[[0, 2]]


def check_settle(document, glb, node):
    """The chunk keeps its ground speed through the bounce, keeps turning while it slides, and lies on a flat face at 1.0 s."""
    block = document["clips"]["destruction"]
    times = block["times"]
    local, rest = glb.local_points(node), np.array(glb.nodes[glb.by_name[node]]["translation"])
    frames = [clip_frame(document, node, k) for k in range(block["frames"])]
    clearance = [apply(f, local, rest)[:, 1].min() for f in frames]
    landing = touchdown(clearance)
    end = frame_at(times, clip.SETTLE_START)
    on_face = apply(frames[end], local, rest)[:, 1]
    flat = int((on_face < on_face.min() + 0.004).sum())
    report(abs(on_face.min()) < EPS and flat >= 3, f"clip: {node} lies on the ground on a flat face at 1.0 s ({flat} vertices on it, lowest {on_face.min():.4f})")
    slid = np.linalg.norm(ground_point(frames[end]) - ground_point(frames[landing]))
    report(slid >= 0.05, f"clip: {node} carries its ground speed after landing ({slid:.2f} tiles from landing to 1.0 s)")
    bounce = np.linalg.norm(ground_point(frames[landing + 1]) - ground_point(frames[landing]))
    report(bounce >= 0.02, f"clip: {node} moves along the ground during the bounce ({bounce:.2f} tiles), not straight up")
    turned = abs(float(np.dot(frames[landing]["rotation"], frames[end]["rotation"])))
    report(turned < 0.9999, f"clip: {node} is still turning at landing (quaternion dot {turned:.4f})")


def check_clip_motion(document, glb):
    for node in sorted(CHUNK_NODES):
        check_chunk_motion(document, glb, node)
        check_settle(document, glb, node)


def main():
    directory = sys.argv[1]
    glbs = {state: Glb(os.path.join(directory, f"boulder-{state}.glb")) for state in TRIANGLE_LIMITS}
    for state, glb in glbs.items():
        check_common(glb, state)
    check_standing(glbs["intact"], "intact")
    check_standing(glbs["cracked"], "cracked")
    check_destruction(glbs["destruction"], glbs["cracked"])
    check_states(glbs["intact"], glbs["cracked"])
    with open(os.path.join(directory, "boulder-destruction-anim.json")) as handle:
        document = json.load(handle)
    check_clip_shape(document, glbs["destruction"])
    check_clip_motion(document, glbs["destruction"])
    print(f"CHECK {'FAIL' if failures else 'PASS'} failures={len(failures)}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
