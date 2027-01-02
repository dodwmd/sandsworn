"""Checks on the committed Tessarine infantry GLBs and their clip (plain Python with numpy, no Blender).

nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/tess_infantry_check.py public/models/tessarine/units"
Runs the shared figure checks of the Meridian pipeline (GLB contract, node tree, pivots, wear bands, walk and fire clip), then
the Tessarine rules of docs/art-bible/11-tessarine.md: TEAM share at the RTS camera (rear view and 8-azimuth mean inside the
infantry band, and at least 10% at every one of the 8 azimuths, at wear 100 and 60), TEAM placement (30 degrees upward and
vertical faces on two opposite sides), TEAM parts present in every state and never smaller at wear 60 and 25, at most 3 TEAM
islands, every TEAM panel at least 0.12 across the cloth, the mantle beat of at least 0.06 tile (T6), the anchors of each
state, the triangle budget (580), the palette (no amber), the canvas of every cloth part over its whole surface (at least
CIEDE2000 20 from every sand, and within 3 of the palette canvas at wear 100), the baked base colour map of every state (value
split gated on visible area (textured area printed as INFO), salt white at most 3% of the surface at wear 100, 60 and 25 under both weightings, TEAM grey, a scorched neutral wreck) and, in the rest pose and in every walk and fire pose,
a sealed skin, no floating piece, a mantle hem that clears the body and TEAM cloth that nothing cuts.
Prints CHECK_PASS and exits 0, or one FAIL line per problem and exits 1.
"""

import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in (HERE, os.path.join(HERE, "..", "meridian")):
    sys.path.insert(0, folder)
import figure_check as shared
import figure_clip as clip
import figure_data as data
import tess_infantry_clearance as clearance
import tess_infantry_color as color
import tess_infantry_maps_check as maps
import tess_infantry_palette as pal
import tess_infantry_panels as panels
import tess_infantry_pieces as pieces
import tess_infantry_rig as rig
import tess_infantry_salt as salt
import tess_infantry_seal as seal
import tess_infantry_team as team
import tess_infantry_value as value
from tess_figure_spec import FigureSpec

TEAM_BAND = (0.12, 0.18)
BAND_STATES = (100, 60)
CLEAN_WEAR = 100
AZIMUTH_FLOOR = 0.10
UP_NORMAL_Z, UP_SHARE_MIN, OPPOSITE_AREA_MIN = 0.5, 0.30, 0.005
MIN_BEAT = 0.06
SMOKE_STATES = (25, 0)
INFANTRY = FigureSpec(data.model_for("tessarine/infantry"), 580, "smoke_pack", clearance, maps.CANVAS_PARTS, value.FRAME_PARTS)


def state_glb(directory, spec, wear):
    return shared.Glb(os.path.join(directory, spec.model["id"] + data.STATE_FILES[wear] + ".glb"), spec.model)


def state_label(spec, wear):
    return f"{spec.model['id']}{data.STATE_FILES[wear] or ' (wear 100)'}"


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


def team_areas(glb, spec):
    corners, flags, owners = team_triangles(glb)
    return {name: float(triangle_area(corners[flags & (owners == name)]).sum()) for name in spec.model["team_parts"]}


def share_floor_problems(shares, label):
    weakest = min(shares, key=shares.get)
    return [f"{label}: TEAM share {100 * shares[weakest]:.2f}% at azimuth {weakest}, under the {100 * AZIMUTH_FLOOR:.0f}% floor"] if shares[weakest] < AZIMUTH_FLOOR else []


def share_problems(glb, wear, label):
    corners, flags, _ = team_triangles(glb)
    shares = team.shares(corners, flags)
    rear, mean = 100 * shares[0], 100 * sum(shares.values()) / len(shares)
    per_azimuth = " ".join(f"{az}:{100 * share:.1f}%" for az, share in shares.items())
    print(f"TEAM_SHARE {label} rear(az0) {rear:.2f}% mean8 {mean:.2f}% [{per_azimuth}]")
    if wear not in BAND_STATES:
        return []
    low, high = (100 * edge for edge in TEAM_BAND)
    problems = [f"{label}: TEAM share rear {rear:.2f}% mean8 {mean:.2f}% outside {low:.0f}-{high:.0f}%"] if not (low <= rear <= high and low <= mean <= high) else []
    return problems + share_floor_problems(shares, label)


def placement_problems(corners, flags, label):
    """Chapter 00 2.3: TEAM on faces whose normal is at least 30 degrees above horizontal, and on vertical faces on two opposite sides."""
    team_corners = corners[flags]
    cross = np.cross(team_corners[:, 1] - team_corners[:, 0], team_corners[:, 2] - team_corners[:, 0])
    area = np.linalg.norm(cross, axis=1) / 2
    normal = cross / np.maximum(2 * area[:, None], 1e-12)
    up = float(area[normal[:, 2] >= UP_NORMAL_Z].sum() / area.sum())
    vertical = np.abs(normal[:, 2]) < UP_NORMAL_Z
    opposite = [min(area[vertical & (sign * normal[:, axis] >= UP_NORMAL_Z)].sum() for sign in (1, -1)) for axis in (0, 1)]
    print(f"TEAM_PLACEMENT {label} up-facing {100 * up:.1f}% of the TEAM area, opposite vertical sides x {opposite[0]:.4f} y {opposite[1]:.4f}")
    problems = [f"{label}: only {100 * up:.1f}% of the TEAM area faces 30 degrees or more upward, under {100 * UP_SHARE_MIN:.0f}%"] if up < UP_SHARE_MIN else []
    return problems + ([f"{label}: no vertical TEAM faces on two opposite sides"] if max(opposite) < OPPOSITE_AREA_MIN else [])


def part_problems(glb, spec, label):
    corners, flags, owners = team_triangles(glb)
    carriers = set(owners[flags])
    expected = set(spec.model["team_parts"])
    problems = [f"{label}: TEAM parts {sorted(carriers)} differ from {sorted(expected)}"] if carriers != expected else []
    islands = shared.team_islands(glb)
    print(f"TEAM_ISLANDS {label} {islands}")
    return problems + ([f"{label}: {islands} TEAM islands"] if islands > shared.MAX_TEAM_ISLANDS else [])


def survival_problems(directory, spec):
    rest = team_areas(state_glb(directory, spec, 100), spec)
    problems = []
    for wear in (60, 25):
        for name, area in team_areas(state_glb(directory, spec, wear), spec).items():
            if area < rest[name] * 0.999:
                problems.append(f"wear {wear}: TEAM area of {name} {area:.4f} is below wear 100 ({rest[name]:.4f})")
    return problems


def beat_tip(glb, model):
    """Largest distance any mantle vertex moves between rest and the walk peak (T6)."""
    node = glb.parts()["mantle"]
    points = glb.world_vertices(node)
    moved = clip.rotate_about_x(points, glb.origin(node), model["walk_mantle"])
    return float(np.linalg.norm(moved - points, axis=1).max())


def beat_problems(glb, model, label):
    tip = beat_tip(glb, model)
    print(f"BEAT {label} mantle tip swing {tip:.3f} tile at {model['walk_mantle']} deg")
    return [f"{label}: mantle beat {tip:.3f} under {MIN_BEAT}"] if tip < MIN_BEAT else []


def anchor_problems(glb, spec, wear, label):
    found = {name for name in glb.index if name.startswith(("anchor_", "smoke_"))}
    expected = {"anchor_muzzle"} | ({spec.smoke_anchor} if wear in SMOKE_STATES else set())
    return [f"{label}: anchors {sorted(found)}, expected {sorted(expected)}"] if found != expected else []


def triangle_problems(glb, spec, label):
    total = sum(len(glb.triangles(node)) for node in glb.parts().values())
    print(f"TRIANGLES {label} {total}")
    return [f"{label}: {total} triangles over the {spec.tri_target} target"] if total > spec.tri_target else []


def palette_problems():
    problems = [f"palette {name} {hex_value} is amber" for name, hex_value in pal.HEX.items() if maps.is_amber(np.array(pal.hex_rgb(hex_value)))]
    canvas = color.to_lab(pal.hex_rgb(pal.HEX[pal.CANVAS]))
    for sand in pal.SAND:
        delta = float(color.delta_e_2000(canvas, color.to_lab(pal.hex_rgb(sand))))
        print(f"PALETTE canvas to sand {sand} CIEDE2000 {delta:.2f}")
        if delta < pal.SAND_DELTA_E_MIN:
            problems.append(f"canvas base colour is {delta:.2f} from sand {sand}")
    return problems


def canvas_problems(glb, spec, wear, label):
    """Every canvas part, over its whole surface: at least CIEDE2000 20 from each sand and, clean (wear 100), within 3 of the canvas base."""
    problems = []
    for name, (texels, mean, delta, sands) in maps.canvas_distances(glb, spec.canvas_parts).items():
        print(f"CANVAS {label} {name} texels {texels} mean {np.round(mean, 3).tolist()} base {delta:.2f} " + " ".join(f"{sand}:{away:.2f}" for sand, away in sands.items()))
        problems += [f"{label}: canvas of {name} is {away:.2f} from sand {sand}" for sand, away in sands.items() if away < pal.SAND_DELTA_E_MIN]
        if wear == CLEAN_WEAR and delta > pal.CANVAS_DELTA_E_MAX:
            problems.append(f"{label}: canvas of {name} is {delta:.2f} from the palette canvas, over {pal.CANVAS_DELTA_E_MAX}")
    return problems


def team_grey_problems(glb, wear, label):
    grey, low, high, texels, kept = maps.team_grey(glb)
    saturation = maps.team_saturation(glb)
    print(f"TEAM_GREY {label} mean {grey:.3f} p1 {low:.3f} p99 {high:.3f} texels {texels} kept {kept:.2f} saturation {saturation:.3f}")
    if wear == 0:
        return wreck_grey_problems(label, grey, saturation)
    problems = [f"{label}: TEAM grey mean {grey:.3f} outside {maps.TEAM_GREY_MEAN}"] if not maps.TEAM_GREY_MEAN[0] <= grey <= maps.TEAM_GREY_MEAN[1] else []
    return problems + ([f"{label}: only {kept:.2f} of the TEAM zone keeps half its luminance, under {maps.TEAM_KEEP_SHARE}"] if kept < maps.TEAM_KEEP_SHARE else [])


def wreck_grey_problems(label, grey, saturation):
    low, high = maps.WRECK_TEAM_GREY_MEAN
    problems = [f"{label}: wreck TEAM stubs have luminance {grey:.3f}, outside {low}-{high} (scorched dark)"] if not low <= grey <= high else []
    return problems + ([f"{label}: wreck TEAM stubs have saturation {saturation:.3f}, not neutral grey"] if saturation > maps.WRECK_TEAM_SATURATION else [])


def map_problems(glb, spec, wear, label):
    amber = maps.amber_texels(glb)
    print(f"AMBER {label} texels {amber}")
    problems = [f"{label}: {amber} amber texels outside the TEAM zone"] if amber else []
    problems += canvas_problems(glb, spec, wear, label) + team_grey_problems(glb, wear, label)
    parts_footprint = value.footprint(glb)
    return problems + value.value_problems(glb, wear, label, parts_footprint, spec.frame_parts) + salt.salt_problems(glb, wear, label, parts_footprint)


def geometry_problems(glb, spec, document, wear, label):
    """Seal, floating pieces, mantle hem and TEAM cloth in the rest pose and in every clip pose (walk is valid for wear 100, 60, 25)."""
    problems, skeleton = [], rig.rig_from_glb(glb)
    for pose, soup in rig.poses(skeleton, document, wear):
        where = f"{label} {pose}"
        problems += seal.seal_problems(rig.all_triangles(soup), where) + pieces.floating_problems(soup, where)
        problems += spec.clearance.clearance_problems(soup, skeleton.team, where, wear)
    return problems


def panel_problems(glb, spec, label):
    skeleton = rig.rig_from_glb(glb)
    return panels.width_problems(skeleton.triangles, skeleton.team, spec.model["team_parts"], label)


def state_problems(directory, spec, wear, document):
    label, glb = state_label(spec, wear), state_glb(directory, spec, wear)
    problems = share_problems(glb, wear, label) + part_problems(glb, spec, label) + anchor_problems(glb, spec, wear, label)
    problems += placement_problems(*team_triangles(glb)[:2], label) if wear else []
    problems += (panel_problems(glb, spec, label) if wear else []) + triangle_problems(glb, spec, label) + map_problems(glb, spec, wear, label)
    problems += geometry_problems(glb, spec, document, wear, label)
    return problems + (beat_problems(glb, spec.model, label) if wear == 100 else [])


def tessarine_problems(directory, spec=INFANTRY):
    document = json.load(open(os.path.join(directory, spec.model["id"] + "-anim.json")))
    problems = palette_problems() + survival_problems(directory, spec)
    for wear in data.STATE_ORDER:
        problems += state_problems(directory, spec, wear, document)
    return problems


def main():
    directory = sys.argv[1]
    model = INFANTRY.model
    problems = shared.damage_problems(model) + shared.state_problems(directory, model) + shared.clip_problems(directory, model)
    problems += tessarine_problems(directory)
    for line in problems:
        print("FAIL", line)
    print("CHECK_PASS" if not problems else f"CHECK_FAIL {len(problems)}")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
