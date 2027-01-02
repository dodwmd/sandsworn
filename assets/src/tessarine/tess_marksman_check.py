"""Checks on the committed Tessarine gale marksman GLBs and their clip (plain Python with numpy, no Blender).

nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/tess_marksman_check.py public/models/tessarine/units"
Runs the shared figure checks of the Meridian pipeline and every rule of tess_infantry_check (TEAM share, placement, islands,
panel width, beat, palette, canvas, value split by visible area, salt share, TEAM grey, seal, floating pieces, TEAM cuts), bound
to the marksman's model, its canvas parts, its frame parts, its smoke anchor and its triangle target, with the cloak hem rule of
tess_marksman_clearance in place of the mantle hem rule. On top of that: the class box within 5% at wear 100, no amber, no untagged
cloth brighter than luminance 0.12 at the wreck (chapter 11 section 5), and a record of the cord and salt share of the visible
surface. Prints CHECK_PASS and exits 0, or one FAIL line per problem and exits 1.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in (HERE, os.path.join(HERE, "..", "meridian")):
    sys.path.insert(0, folder)
import figure_check as shared
import figure_data as data
import tess_infantry_check as check
import tess_infantry_color as color
import tess_infantry_maps_check as maps
import tess_infantry_palette as pal
import tess_infantry_salt as salt
import tess_infantry_value as value
import tess_marksman_clearance
from tess_marksman_data import MODEL

TRI_TARGET = 600
CANVAS_PARTS = ("head", "neck_cloth", "mantle")
FRAME_PARTS = ("leg_L", "leg_R", "hips")
CLOTH_NODES = ("head", "torso", "neck_cloth", "mantle", "sash", "gaiter_L", "gaiter_R")
WRECK_CLOTH_MAX = 0.12
BOX_TOLERANCE = 0.05
ERODE_TEXELS = 2


def bind():
    """Point the infantry check modules at the marksman: they read their model facts from module constants."""
    check.MODEL = data.model_for(MODEL["key"])
    check.TRI_TARGET = TRI_TARGET
    check.SMOKE_ANCHOR = "smoke_cloak"
    check.clearance = tess_marksman_clearance
    maps.CANVAS_PARTS = CANVAS_PARTS
    value.FRAME_PARTS = FRAME_PARTS


def box_problems(size, wear, label):
    """The rest pose fills the class box (width x length x height) within 5%; the damaged states only print."""
    print(f"BOX {label} width {size[0]:.3f} length {size[1]:.3f} height {size[2]:.3f} (box {MODEL['box']})")
    if wear != 100:
        return []
    names = ("width", "length", "height")
    return [f"{label}: {name} {size[i]:.3f} is not {target} within {100 * BOX_TOLERANCE:.0f}%" for i, (name, target) in enumerate(zip(names, MODEL["box"])) if abs(size[i] - target) > BOX_TOLERANCE * target]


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


def record_problems(glb, label):
    footprint = value.footprint(glb)
    print(f"REGION_SHARE {label} cord {100 * region_share(glb, pal.CORD, footprint):.2f}% salt {100 * region_share(glb, pal.SALT, footprint):.2f}% (visible area)")
    return []


def extra_problems(directory):
    problems = []
    for wear in data.STATE_ORDER:
        glb, label = check.state_glb(directory, wear), check.state_label(wear)
        problems += box_problems(glb_size(glb), wear, label) + record_problems(glb, label)
        problems += wreck_cloth_problems(glb, label) if wear == 0 else []
    return problems


def main():
    bind()
    directory = sys.argv[1]
    problems = shared.damage_problems(check.MODEL) + shared.state_problems(directory, check.MODEL) + shared.clip_problems(directory, check.MODEL)
    problems += check.tessarine_problems(directory) + extra_problems(directory)
    for line in problems:
        print("FAIL", line)
    print("CHECK_PASS" if not problems else f"CHECK_FAIL {len(problems)}")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
