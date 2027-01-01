#!/usr/bin/env python3
"""Checks on the committed Tessarine infantry GLBs and their clip (plain Python with numpy, no Blender).

nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/tess_infantry_check.py public/models/tessarine/units"
Runs the shared figure checks of the Meridian pipeline (GLB contract, node tree, pivots, wear bands, walk and fire clip), then
the Tessarine rules of docs/art-bible/11-tessarine.md: TEAM share at the RTS camera (rear view and 8-azimuth mean inside the
infantry band at wear 100 and 60), TEAM parts present in every state and never smaller at wear 60 and 25, at most 3 TEAM islands,
the mantle beat of at least 0.06 tile (T6), the anchors of each state, the palette (no amber, canvas at least CIEDE2000 20 from
every sand) and the baked base colour map of every state. Prints CHECK_PASS and exits 0, or one FAIL line per problem and exits 1.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in (HERE, os.path.join(HERE, "..", "meridian")):
    sys.path.insert(0, folder)
import figure_check as shared
import figure_clip as clip
import figure_data as data
import tess_infantry_color as color
import tess_infantry_maps_check as maps
import tess_infantry_palette as pal
import tess_infantry_team as team

MODEL = data.model_for("tessarine/infantry")
TEAM_BAND = (0.12, 0.18)
BAND_STATES = (100, 60)
TRI_TARGET = 600
MIN_BEAT = 0.06
MIN_PANEL = (0.25, 0.12)
PANEL_SLACK = 0.005
SMOKE_STATES = (25, 0)


def state_glb(directory, wear):
    return shared.Glb(os.path.join(directory, MODEL["id"] + data.STATE_FILES[wear] + ".glb"), MODEL)


def team_triangles(glb):
    """World triangles (n, 3, 3), the TEAM flag of each, and the owning part name of each."""
    corners, flags, owners = [], [], []
    for name, node in glb.parts().items():
        tris = glb.triangles(node)
        corners.append(glb.world_vertices(node)[tris])
        flags.append((glb.colours(node)[:, 0][tris] > 0.5).all(axis=1))
        owners += [name] * len(tris)
    return np.concatenate(corners), np.concatenate(flags), np.array(owners)


def triangle_area(corners):
    return np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1) / 2


def team_areas(glb):
    corners, flags, owners = team_triangles(glb)
    return {name: float(triangle_area(corners[flags & (owners == name)]).sum()) for name in MODEL["team_parts"]}


def share_problems(glb, wear, label):
    corners, flags, _ = team_triangles(glb)
    shares = team.shares(corners, flags)
    rear, mean = 100 * shares[0], 100 * sum(shares.values()) / len(shares)
    per_azimuth = " ".join(f"{az}:{100 * share:.1f}%" for az, share in shares.items())
    print(f"TEAM_SHARE {label} rear(az0) {rear:.2f}% mean8 {mean:.2f}% [{per_azimuth}]")
    low, high = (100 * edge for edge in TEAM_BAND)
    if wear in BAND_STATES and not (low <= rear <= high and low <= mean <= high):
        return [f"{label}: TEAM share rear {rear:.2f}% mean8 {mean:.2f}% outside {low:.0f}-{high:.0f}%"]
    return []


def part_problems(glb, label):
    corners, flags, owners = team_triangles(glb)
    carriers = set(owners[flags])
    problems = [f"{label}: TEAM parts {sorted(carriers)} differ from {sorted(MODEL['team_parts'])}"] if carriers != set(MODEL["team_parts"]) else []
    islands = shared.team_islands(glb)
    print(f"TEAM_ISLANDS {label} {islands}")
    return problems + ([f"{label}: {islands} TEAM islands"] if islands > shared.MAX_TEAM_ISLANDS else [])


def survival_problems(directory):
    rest = team_areas(state_glb(directory, 100))
    problems = []
    for wear in (60, 25):
        for name, area in team_areas(state_glb(directory, wear)).items():
            if area < rest[name] * 0.999:
                problems.append(f"wear {wear}: TEAM area of {name} {area:.4f} is below wear 100 ({rest[name]:.4f})")
    return problems


def panel_problems(glb, label):
    corners, flags, owners = team_triangles(glb)
    problems = []
    for name in MODEL["team_parts"]:
        points = corners[flags & (owners == name)].reshape(-1, 3)
        extent = np.sort(points.max(axis=0) - points.min(axis=0))[::-1]
        print(f"TEAM_PANEL {label} {name} extent {extent[0]:.3f} x {extent[1]:.3f}")
        if extent[0] < MIN_PANEL[0] - PANEL_SLACK or extent[1] < MIN_PANEL[1] - PANEL_SLACK:
            problems.append(f"{label}: TEAM part {name} is {extent[0]:.3f} x {extent[1]:.3f}, under {MIN_PANEL[0]} x {MIN_PANEL[1]}")
    return problems


def beat_tip(glb):
    """Largest distance any mantle vertex moves between rest and the walk peak (T6)."""
    node = glb.parts()["mantle"]
    points = glb.world_vertices(node)
    pivot = glb.origin(node)
    moved = clip.rotate_about_x(points, pivot, MODEL["walk_mantle"])
    return float(np.linalg.norm(moved - points, axis=1).max())


def beat_problems(glb, label):
    tip = beat_tip(glb)
    print(f"BEAT {label} mantle tip swing {tip:.3f} tile at {MODEL['walk_mantle']} deg")
    return [f"{label}: mantle beat {tip:.3f} under {MIN_BEAT}"] if tip < MIN_BEAT else []


def anchor_problems(glb, wear, label):
    found = {name for name in glb.index if name.startswith(("anchor_", "smoke_"))}
    expected = {"anchor_muzzle"} | ({"smoke_pack"} if wear in SMOKE_STATES else set())
    return [f"{label}: anchors {sorted(found)}, expected {sorted(expected)}"] if found != expected else []


def triangle_problems(glb, label):
    total = sum(len(glb.triangles(node)) for node in glb.parts().values())
    print(f"TRIANGLES {label} {total}")
    return [f"{label}: {total} triangles over the {TRI_TARGET} target"] if total > TRI_TARGET else []


def palette_problems():
    problems = [f"palette {name} {value} is amber" for name, value in pal.HEX.items() if pal.is_amber(pal.hex_rgb(value))]
    canvas = color.to_lab(pal.hex_rgb(pal.HEX[pal.CANVAS]))
    for sand in pal.SAND:
        delta = float(color.delta_e_2000(canvas, color.to_lab(pal.hex_rgb(sand))))
        print(f"PALETTE canvas to sand {sand} CIEDE2000 {delta:.2f}")
        if delta < pal.SAND_DELTA_E_MIN:
            problems.append(f"canvas base colour is {delta:.2f} from sand {sand}")
    return problems


def map_problems(glb, wear, label):
    problems = []
    amber = maps.amber_texels(glb)
    print(f"AMBER {label} texels {amber}")
    problems += [f"{label}: {amber} amber texels outside the TEAM zone"] if amber else []
    if "coat" in glb.parts():
        distances, mean = maps.canvas_distances(glb)
        print(f"CANVAS {label} mean {np.round(mean, 3).tolist()} CIEDE2000 " + " ".join(f"{sand}:{delta:.2f}" for sand, delta in distances.items()))
        problems += [f"{label}: canvas mean is {delta:.2f} from sand {sand}" for sand, delta in distances.items() if delta < pal.SAND_DELTA_E_MIN]
    grey, low, high, texels, kept = maps.team_grey(glb)
    print(f"TEAM_GREY {label} mean {grey:.3f} p1 {low:.3f} p99 {high:.3f} texels {texels} kept {kept:.2f}")
    if wear and not maps.TEAM_GREY_MEAN[0] <= grey <= maps.TEAM_GREY_MEAN[1]:
        problems.append(f"{label}: TEAM grey mean {grey:.3f} outside {maps.TEAM_GREY_MEAN}")
    if wear and kept < maps.TEAM_KEEP_SHARE:
        problems.append(f"{label}: only {kept:.2f} of the TEAM zone keeps half its luminance, under {maps.TEAM_KEEP_SHARE}")
    return problems


def tessarine_problems(directory):
    problems = palette_problems() + survival_problems(directory)
    for wear in data.STATE_ORDER:
        label = f"{MODEL['id']}{data.STATE_FILES[wear] or ' (wear 100)'}"
        glb = state_glb(directory, wear)
        problems += share_problems(glb, wear, label) + part_problems(glb, label) + anchor_problems(glb, wear, label)
        problems += panel_problems(glb, label) if wear else []
        problems += triangle_problems(glb, label) + map_problems(glb, wear, label)
        if wear == 100:
            problems += beat_problems(glb, label)
    return problems


def main():
    directory = sys.argv[1]
    problems = shared.damage_problems(MODEL) + shared.state_problems(directory, MODEL) + shared.clip_problems(directory, MODEL)
    problems += tessarine_problems(directory)
    for line in problems:
        print("FAIL", line)
    print("CHECK_PASS" if not problems else f"CHECK_FAIL {len(problems)}")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
