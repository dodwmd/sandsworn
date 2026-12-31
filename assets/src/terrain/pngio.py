"""Deterministic 8-bit PNG output and input for the terrain textures (numpy arrays, rows top to bottom)."""

import struct
import zlib

import numpy as np

SIGNATURE = b"\x89PNG\r\n\x1a\n"
COLOR_TYPES = {1: 0, 3: 2, 4: 6}


def _chunk(kind, payload):
    body = kind + payload
    return struct.pack(">I", len(payload)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)


def _filtered_rows(pixels, mode):
    rows = pixels.reshape(pixels.shape[0], -1).astype(np.uint8)
    if mode == "sub":
        step = pixels.shape[2]
        shifted = np.zeros_like(rows)
        shifted[:, step:] = rows[:, :-step]
        return 1, (rows - shifted).astype(np.uint8)
    shifted = np.zeros_like(rows)
    shifted[1:] = rows[:-1]
    return 2, (rows - shifted).astype(np.uint8)


def _encode(pixels, mode):
    kind, rows = _filtered_rows(pixels, mode)
    tagged = np.concatenate([np.full((rows.shape[0], 1), kind, dtype=np.uint8), rows], axis=1)
    return zlib.compress(tagged.tobytes(), 9)


def write_png(path, pixels):
    """pixels: uint8 array (height, width, channels) with channels 1, 3 or 4."""
    height, width, channels = pixels.shape
    header = struct.pack(">IIBBBBB", width, height, 8, COLOR_TYPES[channels], 0, 0, 0)
    data = min((_encode(pixels, mode) for mode in ("sub", "up")), key=len)
    with open(path, "wb") as handle:
        handle.write(SIGNATURE + _chunk(b"IHDR", header) + _chunk(b"IDAT", data) + _chunk(b"IEND", b""))


def _idat(blob):
    data, cursor = b"", 8
    while cursor < len(blob):
        length = struct.unpack(">I", blob[cursor : cursor + 4])[0]
        if blob[cursor + 4 : cursor + 8] == b"IDAT":
            data += blob[cursor + 8 : cursor + 8 + length]
        cursor += 12 + length
    return data


def _unfilter(raw, channels):
    rows = np.zeros((raw.shape[0], raw.shape[1] - 1), dtype=np.uint8)
    for index, line in enumerate(raw):
        kind, body = line[0], line[1:]
        if kind == 0:
            rows[index] = body
        elif kind == 1:
            rows[index] = np.cumsum(body.reshape(-1, channels), axis=0, dtype=np.uint8).reshape(-1)
        elif kind == 2:
            rows[index] = body + (rows[index - 1] if index else 0)
        else:
            raise ValueError(f"unsupported PNG row filter {kind}")
    return rows


def read_png(path):
    """Read an 8-bit, non-interlaced PNG with row filters none, sub or up; returns uint8 (height, width, channels)."""
    with open(path, "rb") as handle:
        blob = handle.read()
    if blob[:8] != SIGNATURE:
        raise ValueError(f"{path}: not a PNG")
    width, height, depth, color, _, _, interlace = struct.unpack(">IIBBBBB", blob[16:29])
    if depth != 8 or interlace != 0 or color not in COLOR_TYPES.values():
        raise ValueError(f"{path}: unsupported PNG (bit depth {depth}, colour type {color}, interlace {interlace})")
    channels = {value: key for key, value in COLOR_TYPES.items()}[color]
    raw = np.frombuffer(zlib.decompress(_idat(blob)), dtype=np.uint8).reshape(height, 1 + width * channels)
    return _unfilter(raw, channels).reshape(height, width, channels)
