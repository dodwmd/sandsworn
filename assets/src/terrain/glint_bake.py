"""Bake the glint textures headless: Cycles evaluates the procedural fields, numpy lights and packs them.

nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/glint_bake.py -- <outdir>"

Writes glint.png (1024, 2 by 2 tiles), glint-normal.png (128, one repeat per tile) and glint-mask-<stage>.png (256 RGBA).
"""

import os
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import glint_art
import glint_fields
import glint_normal
import glint_sparks
import glint_stages
import palette
import pngio
from glint_art import SIZE

FIELD_SIZES = {"hairline": SIZE, "rosette": SIZE, "macro": SIZE, "normal": palette.GLINT_SIZES["glint-normal"]}


def render_fields(workdir):
    return {name: glint_fields.render_field(name, size, workdir) for name, size in FIELD_SIZES.items()}


def write(outdir, name, pixels):
    path = os.path.join(outdir, f"{name}.png")
    pngio.write_png(path, pixels)
    print(f"BAKED {name} {pixels.shape[0]}px {os.path.getsize(path)} bytes", flush=True)


def bake_all(fields, outdir):
    encoded, _, pan = glint_art.albedo_encoded(fields)
    rosette_height = glint_art.rosette_height(pan, fields["rosette"])
    stages = glint_stages.stage_fields(rosette_height, fields["rosette"], fields["macro"])
    sites = glint_sparks.find_sites(rosette_height)
    standing = {stage: glint_sparks.stage_sites(sites, stage, glint_stages.mask_grain(channels)) for stage, channels in stages.items()}
    albedo = glint_sparks.paint_discs(encoded, standing["full"])
    write(outdir, "glint", np.floor(np.clip(albedo, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8))
    write(outdir, "glint-normal", glint_normal.rosette_normal(fields["normal"]))
    mask_size = palette.GLINT_SIZES["glint-mask-full"]
    for stage, channels in stages.items():
        alpha = glint_sparks.alpha_blocks(standing[stage], mask_size)
        write(outdir, f"glint-mask-{stage}", glint_stages.mask_pixels(channels, alpha))


def main():
    outdir = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
    os.makedirs(outdir, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="glint-bake-") as workdir:
        bake_all(render_fields(workdir), outdir)


if __name__ == "__main__":
    main()
