"""Bake the three chasm maps in numpy: floor, wall and the depth mask. Tone only, so no Cycles lighting is baked in.

nix-shell --run "blender -b --factory-startup --python-exit-code 1 --python assets/src/terrain/chasm_bake.py -- <outdir> [only=name,name]"

The grade and value floor are the terrain bake's own (bake.py), so every albedo mean lands on its base hex and no pixel is
darker than the 15 percent value floor of art bible 6.3. Orientation: u is east along the run, v is up the wall.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bake
import chasm_depth
import chasm_palette as cp
import chasm_tex
import palette
import pngio


def to_pixels(encoded):
    return np.floor(encoded * 255.0 + 0.5).astype(np.uint8)


def graded(tone, codes):
    graded_linear, gain = bake.grade_to_base(chasm_tex.ramp(tone, codes), codes[0])
    print(f"GRADE gain {np.round(gain, 3).tolist()}", flush=True)
    return bake.lift_to_floor(bake.linear_to_srgb(graded_linear))


def floor_pixels():
    return to_pixels(graded(chasm_tex.floor_tone(cp.SIZES["chasm-floor"]), cp.FLOOR))


def wall_pixels():
    size = cp.SIZES["chasm-wall"]
    encoded = graded(chasm_tex.wall_tone(size), cp.WALL)
    rim = chasm_tex.rim_mask(size)[..., None]
    lip = np.array(palette.hex_to_srgb(cp.RIM_LIP))
    return to_pixels(encoded * (1.0 - rim) + lip * rim)


MAPS = {"chasm-floor": floor_pixels, "chasm-wall": wall_pixels, "chasm-depth": chasm_depth.build_depth_mask}


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    outdir = os.path.abspath(args[0])
    only = next((a.split("=")[1].split(",") for a in args[1:] if a.startswith("only=")), list(MAPS))
    os.makedirs(outdir, exist_ok=True)
    for name, make in MAPS.items():
        if name in only:
            path = os.path.join(outdir, f"{name}.png")
            pngio.write_png(path, make())
            print(f"BAKED {name} {cp.SIZES[name]}px {os.path.getsize(path)} bytes", flush=True)


if __name__ == "__main__":
    main()
