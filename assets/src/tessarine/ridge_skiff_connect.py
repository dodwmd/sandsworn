#!/usr/bin/env python3
"""Connectivity of the ridge skiff GLBs: every piece touches the rest in every state and pose, and the runners sit on z 0.

nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/ridge_skiff_connect.py public/models/tessarine/units"
A piece is one welded component of one part. Two pieces touch when surface samples of each (spacing 0.002) fall in the same or
neighbouring 0.004 voxel, so a gap over about 0.006 is not contact. The poses are the ones of ridge_skiff_seal: at rest, the
sail turned +-12 degrees about its pivot, the barrel slid back 0.08 along its axis. The states are all four wear states, so a
part that loses its stay or its runner's offset is checked as it is. Each runner's lowest point must be on z 0.
Prints one FAIL line per finding and CONNECT_OK, and with `pairs` the touching part pairs seen in any state or pose.
"""

import itertools
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import ridge_skiff_glb as glb
import ridge_skiff_seal as seal
import ridge_skiff_team as team

SAMPLE_SPACING = 0.002
VOXEL = 0.004
GROUND_TOLERANCE = 0.002
RUNNERS = ("runner_L", "runner_R")
NEIGHBOURS = np.array(list(itertools.product((-1, 0, 1), repeat=3)))


def surface_points(triangles):
    """Points on every triangle at about SAMPLE_SPACING: its corners, edges and interior."""
    out = []
    for a, b, c in triangles:
        steps = max(1, int(np.ceil(max(np.linalg.norm(b - a), np.linalg.norm(c - a), np.linalg.norm(c - b)) / SAMPLE_SPACING)))
        u, v = np.meshgrid(np.arange(steps + 1) / steps, np.arange(steps + 1) / steps)
        inside = u + v <= 1.0 + 1e-9
        out.append(a + np.outer(u[inside], b - a) + np.outer(v[inside], c - a))
    return np.vstack(out)


def pieces_of(triangles_by_part):
    """[(part name, triangles)] for every welded component of every part."""
    return [(name, piece) for name, triangles in triangles_by_part.items() for piece in team.weld_components(triangles)]


def voxel_codes(points):
    cells = np.floor(points / VOXEL).astype(np.int64) + 1000
    return (cells[:, 0] * 4096 + cells[:, 1]) * 4096 + cells[:, 2]


def owned_voxels(pieces):
    """Sorted unique (voxel code, piece index) rows over every piece."""
    rows = []
    for index, (_, triangles) in enumerate(pieces):
        codes = np.unique(voxel_codes(surface_points(triangles)))
        rows.append(np.stack([codes, np.full(len(codes), index)], axis=1))
    return np.unique(np.concatenate(rows), axis=0)


def touching_pairs(pieces):
    """Set of (i, j) piece indices, i < j, whose surface samples share or neighbour a voxel."""
    codes = owned_voxels(pieces)
    keys, owners = codes[:, 0], codes[:, 1]
    found = set()
    for dx, dy, dz in NEIGHBOURS:
        shifted = keys + (dx * 4096 + dy) * 4096 + dz
        low, high = np.searchsorted(keys, shifted, "left"), np.searchsorted(keys, shifted, "right")
        for extra in range(int((high - low).max())):
            mask = (high - low) > extra
            partner = owners[low[mask] + extra]
            found |= {(int(min(a, b)), int(max(a, b))) for a, b in zip(owners[mask], partner) if a != b}
    return found


def components(count, pairs):
    parent = list(range(count))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for a, b in pairs:
        parent[find(a)] = find(b)
    groups = {}
    for index in range(count):
        groups.setdefault(find(index), []).append(index)
    return list(groups.values())


def posed_parts(model):
    """(label, {part: triangles}) at rest and in the three beat poses."""
    parts = model.parts()
    rest = {name: model.triangles(node) for name, node in parts.items()}
    yield "rest", rest
    for degrees in (seal.SAIL_TRIM_DEGREES, -seal.SAIL_TRIM_DEGREES):
        if "sail" in parts:
            yield f"sail {degrees:+.0f}", {**rest, "sail": seal.rotated_about_z(rest["sail"], model.pivot(parts["sail"]), degrees)}
    yield "recoil", {**rest, "barrel": rest["barrel"] - seal.RECOIL * model.axis(parts["barrel"])}


def pose_findings(wear, label, triangles_by_part):
    pieces = pieces_of(triangles_by_part)
    pairs = touching_pairs(pieces)
    groups = components(len(pieces), pairs)
    if len(groups) == 1:
        return [], {frozenset((pieces[i][0], pieces[j][0])) for i, j in pairs if pieces[i][0] != pieces[j][0]}
    groups.sort(key=len, reverse=True)
    loose = [sorted({pieces[i][0] for i in group}) for group in groups[1:]]
    names = sorted({pieces[i][0] for i in groups[0]})
    height = min(float(pieces[i][1][..., 2].min()) for i in groups[1])
    return [f"wear {wear} {label}: {len(groups)} separate groups, {loose} apart from {names} (the loose group's lowest point is z {height:.3f})"], set()


def ground_findings(wear, model):
    found = []
    for name in RUNNERS:
        low = float(model.world_vertices(model.parts()[name])[:, 2].min())
        if abs(low) > GROUND_TOLERANCE:
            found.append(f"wear {wear}: {name} lowest point is z {low:.4f}, not on the ground")
    return found


def check_connected(directory, show_pairs=False):
    found, touching = [], set()
    for wear, model in glb.load_states(directory):
        found += ground_findings(wear, model)
        for label, triangles_by_part in posed_parts(model):
            lines, pairs = pose_findings(wear, label, triangles_by_part)
            found += lines
            touching |= pairs
    if show_pairs:
        print("TOUCHING", sorted(tuple(sorted(pair)) for pair in touching))
    return found


def main(directory, show_pairs=False):
    found = check_connected(directory, show_pairs)
    print("\n".join(f"FAIL {line}" for line in found))
    print("CONNECT_OK" if not found else f"CONNECT_FAILED {len(found)}")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], "pairs" in sys.argv[2:]))
