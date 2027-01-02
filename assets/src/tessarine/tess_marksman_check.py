"""Checks on the committed Tessarine gale marksman GLBs and their clip (plain Python with numpy, no Blender).

nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/tess_marksman_check.py public/models/tessarine/units"
Runs the shared figure checks of the Meridian pipeline and every rule of tess_infantry_check (TEAM share, placement, islands,
panel width, beat, palette, canvas, value split by visible area, salt share, TEAM grey, seal, floating pieces, TEAM cuts), given
the marksman's figure spec (tess_marksman_spec: model, triangle target, smoke anchor, clearance module, canvas and frame parts).
On top of that: the class box, no untagged cloth brighter than luminance 0.12 at the wreck (chapter 11 section 5), no hidden-patch
face that a camera reaches (tess_figure_hidden), the cloak bow, pin and the forked rest (tess_marksman_form_check), and a record
of the cord and salt share and of the light share without TEAM. Prints CHECK_PASS and exits 0, or one FAIL line per problem and
exits 1.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in (HERE, os.path.join(HERE, "..", "meridian")):
    sys.path.insert(0, folder)
import figure_check as shared
import figure_data as data
import tess_figure_hidden as hidden
import tess_infantry_check as check
import tess_infantry_color as color
import tess_infantry_maps_check as maps
import tess_infantry_palette as pal
import tess_infantry_salt as salt
import tess_infantry_value as value
import tess_marksman_form_check as form
from tess_marksman_data import MODEL
from tess_marksman_spec import SPEC, box_problems

CLOTH_NODES = ("head", "torso", "neck_cloth", "mantle", "sash", "gaiter_L", "gaiter_R")
WRECK_CLOTH_MAX = 0.12
ERODE_TEXELS = 2


def glb_size(glb):
    points = np.vstack([glb.world_vertices(node) for node in glb.parts().values()])
    return points.max(axis=0) - points.min(axis=0)


def scorch_problems(texels, label):
    """No untagged cloth texel at the wreck is brighter than scorch (chapter 11 section 5: all untagged cloth is gone)."""
    brightest = float(color.luminance(texels).max()) if len(texels) else 0.0
    print(f"WRECK_CLOTH {label} brightest untagged cloth texel {brightest:.3f}")
    return [f"{label}: untagged cloth texel luminance {brightest:.3f} above {WRECK_CLOTH_MAX} at the wreck"] if brightest > WRECK_CLOTH_MAX else []


def wreck_cloth_problems(glb, label):
    nodes = [node for name, node in glb.parts().items() if name in CLOTH_NODES]
    return scorch_problems(maps.base_colour(glb)[maps.eroded(maps.texels_of(glb, nodes, team=False), ERODE_TEXELS)], label)


def region_share(glb, region, footprint):
    """Share of the camera-visible area whose pre-AO colour is nearest to one palette region (for the record, never gated)."""
    return value.share(value.sampled(footprint, salt.region_image(glb, region)), value.GATED, lambda samples: samples > 0.5)


def light_share_without_team(glb, footprint):
    """Light share of the camera-visible area with the TEAM triangles left out (for the record: whether TEAM counts is an open owner question)."""
    untagged = {}
    for name, node in glb.parts().items():
        weights, rows, columns = footprint[name]
        team = (glb.colours(node)[:, 0][glb.triangles(node)] > 0.5).all(axis=1)
        untagged[name] = ({key: weight * ~team for key, weight in weights.items()}, rows, columns)
    parts = value.sampled(untagged, value.albedo_luminance(glb))
    return value.share(parts, value.GATED, lambda samples: samples >= value.LIGHT)


def record_problems(glb, label):
    footprint = value.footprint(glb)
    cord, salt_share = (100 * region_share(glb, region, footprint) for region in (pal.CORD, pal.SALT))
    print(f"REGION_SHARE {label} cord {cord:.2f}% salt {salt_share:.2f}% (visible area)")
    print(f"LIGHT_SHARE_WITHOUT_TEAM {label} {100 * light_share_without_team(glb, footprint):.1f}% (visible area)")
    return []


def hidden_state_problems(glb, label):
    triangles, flags, owners = hidden.hidden_flags(glb)
    return hidden.hidden_problems(triangles, flags, owners, label)


def extra_problems(directory):
    problems = []
    for wear in data.STATE_ORDER:
        glb, label = check.state_glb(directory, SPEC, wear), check.state_label(SPEC, wear)
        problems += box_problems(glb_size(glb), wear, label) + record_problems(glb, label)
        problems += form.form_problems(glb, wear, label) + hidden_state_problems(glb, label)
        problems += wreck_cloth_problems(glb, label) if wear == 0 else []
    return problems


def main():
    directory = sys.argv[1]
    problems = shared.damage_problems(MODEL) + shared.state_problems(directory, MODEL) + shared.clip_problems(directory, MODEL)
    problems += check.tessarine_problems(directory, SPEC) + extra_problems(directory)
    for line in problems:
        print("FAIL", line)
    print("CHECK_PASS" if not problems else f"CHECK_FAIL {len(problems)}")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
