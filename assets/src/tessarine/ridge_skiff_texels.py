#!/usr/bin/env python3
"""Colour rules on the ridge skiff: the amber rule on every base-map texel, and the canvas against the sand.

nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/ridge_skiff_texels.py public/models/tessarine/units"
Amber rule (chapter 11): hue 15 to 50 degrees with saturation above 0.35 and value above 0.55 is forbidden outside the TEAM
zone, and the committed base map holds TEAM as neutral grey, so no texel may match. Canvas rule: CIEDE2000 of the canvas
base colour, and of its dust drift, against each sand of chapter 01 is at least 20. Decodes 8-bit PNGs itself (no PIL): the
maps Blender writes use the Paeth row filter, which assets/src/terrain/pngio.py does not read (issue #551).
"""

import os
import struct
import sys
import zlib

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import ridge_skiff_colour as colour
import ridge_skiff_glb as glb

CHANNELS = {2: 3, 6: 4}
MAX_AMBER_SHARE = 0.0


def decode_png(blob):
    """(height, width, channels) uint8 array of a non-interlaced 8-bit RGB or RGBA PNG."""
    width, height, depth, kind, _, _, interlace = struct.unpack_from(">IIBBBBB", blob, 16)
    if depth != 8 or kind not in CHANNELS or interlace:
        raise ValueError(f"unsupported PNG depth {depth} colour type {kind} interlace {interlace}")
    data, pos = b"", 8
    while pos < len(blob):
        length, tag = struct.unpack_from(">I4s", blob, pos)
        if tag == b"IDAT":
            data += blob[pos + 8 : pos + 8 + length]
        pos += length + 12
    return unfilter(zlib.decompress(data), width, height, CHANNELS[kind])


def paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    return a if pa <= pb and pa <= pc else b if pb <= pc else c


def unfilter(raw, width, height, channels):
    stride = width * channels
    rows = np.zeros((height, stride), np.int32)
    previous = np.zeros(stride, np.int32)
    for y in range(height):
        start = y * (stride + 1)
        kind, line = raw[start], np.frombuffer(raw, np.uint8, stride, start + 1).astype(np.int32)
        rows[y] = reconstruct(kind, line, previous, channels)
        previous = rows[y]
    return rows.astype(np.uint8).reshape(height, width, channels)


def reconstruct(kind, line, previous, channels):
    if kind == 0:
        return line
    if kind == 2:
        return (line + previous) & 255
    out = np.zeros_like(line)
    for i in range(len(line)):
        left = out[i - channels] if i >= channels else 0
        up = previous[i]
        corner = previous[i - channels] if i >= channels else 0
        predictor = {1: left, 3: (left + up) // 2, 4: paeth(left, up, corner)}[kind]
        out[i] = (line[i] + predictor) & 255
    return out


def base_image(model):
    doc = model.document
    texture = doc["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    return decode_png(model.images()[doc["textures"][texture]["source"]])


def amber_share(pixels):
    rgb = pixels[..., :3].reshape(-1, 3) / 255.0
    maxc, minc = rgb.max(axis=1), rgb.min(axis=1)
    delta = np.where(maxc == minc, 1.0, maxc - minc)
    hue = np.select(
        [maxc == rgb[:, 0], maxc == rgb[:, 1]],
        [((rgb[:, 1] - rgb[:, 2]) / delta) % 6, (rgb[:, 2] - rgb[:, 0]) / delta + 2],
        (rgb[:, 0] - rgb[:, 1]) / delta + 4,
    ) * 60.0
    saturation = np.where(maxc > 0, (maxc - minc) / np.maximum(maxc, 1e-9), 0.0)
    hit = (hue >= colour.AMBER_HUE[0]) & (hue <= colour.AMBER_HUE[1]) & (saturation > colour.AMBER_SATURATION) & (maxc > colour.AMBER_VALUE)
    return float(hit.mean())


def check_palette():
    found = []
    for hex_colour in (colour.PALETTE["canvas"], colour.CANVAS_DUST):
        margins = colour.sand_margins(hex_colour)
        print(f"CANVAS {hex_colour} CIEDE2000 vs sand {[round(m, 2) for m in margins]}")
        found += [f"{hex_colour} is {m:.2f} from a sand, under {colour.MIN_SAND_DELTA}" for m in margins if m < colour.MIN_SAND_DELTA]
    drift = colour.hex_delta(colour.PALETTE["canvas"], colour.CANVAS_DUST)
    if drift > colour.CANVAS_DRIFT + 1e-9:
        found.append(f"canvas dust drift {drift:.2f} over {colour.CANVAS_DRIFT}")
    found += [f"palette {name} {value} is amber" for name, value in colour.PALETTE.items() if colour.is_amber(colour.rgb(value))]
    return found


def main(directory):
    found = check_palette()
    for wear, model in glb.load_states(directory):
        share = amber_share(base_image(model))
        print(f"AMBER wear={wear} share={share:.5f}")
        if share > MAX_AMBER_SHARE:
            found.append(f"wear {wear}: {share:.5f} of base map texels are amber")
    print("\n".join(f"FAIL {line}" for line in found))
    print("COLOUR_OK" if not found else f"COLOUR_FAILED {len(found)}")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
