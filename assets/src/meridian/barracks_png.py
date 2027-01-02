"""Decode the 8-bit PNG base-colour map of a GLB and sample it at triangle centres (plain Python with numpy).

`decode` reads colour types 2 (RGB) and 6 (RGBA) with every row filter. `team_luminance` samples the texture at the UV of the
centre of every TEAM triangle (corner R above 0.5) and returns the Rec. 709 relative luminance (linear) of those texels, and
how far their channels differ (0 is neutral grey).
"""

import struct
import zlib

import numpy as np

from compare_glb import accessor

CHANNELS = {2: 3, 6: 4}
LUMA = np.array([0.2126, 0.7152, 0.0722])


def chunks(data):
    position = 8
    while position < len(data):
        length, kind = struct.unpack_from(">I4s", data, position)
        yield kind, data[position + 8:position + 8 + length]
        position += 12 + length


def paeth(left, up, corner):
    guess = left + up - corner
    near_left, near_up, near_corner = abs(guess - left), abs(guess - up), abs(guess - corner)
    if near_left <= near_up and near_left <= near_corner:
        return left
    return up if near_up <= near_corner else corner


def unfilter_row(kind, line, previous, channels):
    out = bytearray(len(line))
    for x, value in enumerate(line):
        left = out[x - channels] if x >= channels else 0
        up = previous[x]
        corner = previous[x - channels] if x >= channels else 0
        predicted = (0, left, up, (left + up) // 2, paeth(left, up, corner))[kind]
        out[x] = (value + predicted) & 255
    return out


def unfilter(raw, width, height, channels):
    stride = width * channels
    rows, previous = [], bytearray(stride)
    for y in range(height):
        start = y * (stride + 1)
        previous = unfilter_row(raw[start], raw[start + 1:start + 1 + stride], previous, channels)
        rows.append(np.frombuffer(bytes(previous), dtype=np.uint8))
    return np.array(rows).reshape(height, width, channels)


def decode(data):
    """(height, width, channels) uint8 array of an 8-bit RGB or RGBA PNG."""
    header, stream = None, b""
    for kind, body in chunks(data):
        if kind == b"IHDR":
            header = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            stream += body
    width, height, depth, colour = header[:4]
    if depth != 8 or colour not in CHANNELS:
        raise ValueError(f"unsupported PNG: depth {depth}, colour type {colour}")
    return unfilter(zlib.decompress(stream), width, height, CHANNELS[colour])


def srgb_to_linear(values):
    values = values / 255.0
    return np.where(values <= 0.04045, values / 12.92, ((values + 0.055) / 1.055) ** 2.4)


def base_texture(model):
    image = model.doc["images"][model.doc["textures"][model.doc["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]
    view = model.doc["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    return decode(bytes(model.bin[start:start + view["byteLength"]]))


def team_luminance(model):
    """(mean relative luminance, widest channel spread) of the base texels under the centre of every TEAM triangle; None without TEAM."""
    texture = base_texture(model)
    size = np.array(texture.shape[:2][::-1])
    texels = []
    for node in model.parts.values():
        prim = model.doc["meshes"][model.doc["nodes"][node]["mesh"]]["primitives"][0]
        colours = model.colour(prim)
        uv = accessor(model.doc, model.bin, prim["attributes"]["TEXCOORD_0"]).astype(np.float64)
        order = accessor(model.doc, model.bin, prim["indices"]).ravel().reshape(-1, 3)
        team = np.all(colours[order, 0] > 0.5, axis=1)
        centre = uv[order[team]].mean(axis=1)
        pixel = np.clip((centre * size).astype(int), 0, size - 1)
        texels.append(texture[pixel[:, 1], pixel[:, 0], :3])
    found = np.vstack(texels)
    if not len(found):
        return None
    linear = srgb_to_linear(found.astype(float))
    return float((linear @ LUMA).mean()), float((found.max(axis=1) - found.min(axis=1)).max() / 255.0)
