"""Boulder geometry, shared by the low-poly game meshes and the high-poly bake source.

`build(hp, wear)` returns the parts of one state (bmesh, world space, tiles, z up) and its effect anchors. The states use
the pipeline's wear numbers: 100 intact, 60 cracked, 0 destruction (the instant of shatter). Units are tiles; every part
of the standing states stays inside the 1 by 1 art box.

Named volumes of the standing states (chapter 01 1c.2): pedestal (undercut base, 0.8 wide), body (the mass), cap (heavier
upper lobe, 0.98 wide), shoulder (a lobe on the east), foot_pile (stones that reach 0.9 wide). The cracked state cuts a
sector out of the body and cap; the cut piece is `chunk_shifted`, slid 0.05 tile (0.03 out, 0.04 down, no scaling), and the split
faces are fresh rock. The destruction state is five angular fracture chunks (boulder_fracture.py) at their start positions
in the boulder, the lowest on the ground; chunk_1 is the block of the split sector.
"""

import math

from mathutils import Vector

import boulder_fracture as fracture
import boulder_lump as lumps
import boulder_stack as stack
from boulder_finish import finish as finish_part
from boulder_shape import BODY_LEVELS, CAP_LEVELS, HALF, PEDESTAL_LEVELS
from scout_buggy_geo import BPart

INTACT, CRACKED, DESTRUCTION = 100, 60, 0
SPLIT = (13, 15)
SLIP_OUT, SLIP_DOWN = 0.03, -0.04
SLIP_DIRECTION = math.radians(315.0)
SLIP_CLEARANCE = SLIP_OUT * math.cos(math.radians(45.0))

SHOULDER = lumps.Lump((0.36, 0.04, 0.42), (0.13, 0.18, 0.17), 11.0, size=(9, 5))
FOOT_STONES = (
    lumps.Lump((-0.05, -0.36, 0.05), (0.13, 0.10, 0.09), 21.0, on_ground=True, size=(8, 5)),
    lumps.Lump((-0.34, -0.12, 0.05), (0.10, 0.13, 0.09), 23.0, on_ground=True, size=(7, 4)),
    lumps.Lump((-0.30, 0.22, 0.04), (0.11, 0.10, 0.08), 24.0, on_ground=True, size=(7, 4)),
    lumps.Lump((0.37, 0.16, 0.05), (0.10, 0.11, 0.09), 25.0, on_ground=True, size=(8, 5)),
)
SPALL_STONES = (
    lumps.Lump((0.25, -0.445, 0.04), (0.09, 0.08, 0.07), 31.0, on_ground=True, size=(6, 4)),
    lumps.Lump((0.39, -0.24, 0.035), (0.07, 0.07, 0.06), 32.0, on_ground=True, size=(6, 4)),
)
NO_TILT = (0.0, 0.0, 0.0, 0.0)
CELLS = (
    fracture.Cell((293.0, 327.0), (0.42, 0.66), 0.62, 41.0, NO_TILT),
    fracture.Cell((-34.0, 18.0), (0.56, 0.80), 0.30, 42.0, NO_TILT),
    fracture.Cell((113.0, 157.0), (0.84, 1.05), 0.38, 43.0, (0.0, 0.05, 0.0, -0.05), dome=True),
    fracture.Cell((178.0, 222.0), (0.36, 0.60), 0.24, 44.0, NO_TILT),
    fracture.Cell((228.0, 288.0), (0.0, 0.24), 0.24, 45.0, NO_TILT),
)
LUMP_HIGH = (48, 30)
ANCHORS = {"anchor_blast": Vector((0.0, 0.0, 0.55)), "anchor_dust": Vector((0.0, 0.0, 0.02))}


def new_part(name, hp, pivot=(0.0, 0.0, 0.0)):
    return BPart(name, hp, pivot)


def resolution(hp):
    return stack.HIGH if hp else stack.LOW


def stack_part(name, hp, levels, span, dome=False, walls=(), half=HALF):
    part = new_part(name, hp)
    shell = stack.Shell(part, levels, span, resolution(hp), dome, half)
    shell.close_sides()
    for index, toward in walls:
        shell.wall(index, toward)
    return part, shell


def add_stones(part, stones, hp):
    for lump in stones:
        segments, rings = LUMP_HIGH if hp else lump.size
        faces = lumps.add_lump(part, lump, segments, rings, stack.ROCK)
        lumps.drop_hidden(part, faces, lump)


def shoulder_part(hp):
    part = new_part("shoulder", hp)
    add_stones(part, (SHOULDER,), hp)
    return part


def foot_pile_part(hp, wear):
    part = new_part("foot_pile", hp)
    add_stones(part, FOOT_STONES + (SPALL_STONES if wear == CRACKED else ()), hp)
    return part


def standing_parts(hp):
    pedestal, _ = stack_part("pedestal", hp, PEDESTAL_LEVELS, stack.FULL)
    body, _ = stack_part("body", hp, BODY_LEVELS, stack.FULL)
    cap, _ = stack_part("cap", hp, CAP_LEVELS, stack.FULL, dome=True)
    return [body, pedestal, cap]


def cracked_parts(hp):
    """The standing mass with a sector cut out of body and cap, the cut piece slipped, and the bed floor."""
    rest = stack.complement(SPLIT)
    walls_in = ((rest[0], -1), (rest[1], 1))
    pedestal, pedestal_shell = stack_part("pedestal", hp, PEDESTAL_LEVELS, stack.FULL)
    stack.floor_fan(pedestal, pedestal_shell, SPLIT)
    body, _ = stack_part("body", hp, BODY_LEVELS, rest, walls=walls_in)
    cap, _ = stack_part("cap", hp, CAP_LEVELS, rest, dome=True, walls=walls_in)
    chunk, chunk_shell = stack_part("chunk_shifted", hp, BODY_LEVELS + CAP_LEVELS[1:], SPLIT, dome=True,
                                    walls=((SPLIT[0], -1), (SPLIT[1], 1)), half=HALF - SLIP_CLEARANCE)
    chunk_shell.close_bottom()
    slip(chunk)
    return [body, pedestal, cap, chunk]


def slip(part):
    part.shift(Vector((SLIP_OUT * math.cos(SLIP_DIRECTION), SLIP_OUT * math.sin(SLIP_DIRECTION), SLIP_DOWN)))


def standing(hp, wear):
    parts = cracked_parts(hp) if wear == CRACKED else standing_parts(hp)
    parts += [shoulder_part(hp), foot_pile_part(hp, wear)]
    return parts


def chunk_part(index, cell, hp):
    part = new_part(f"chunk_{index}", hp)
    fracture.add_chunk(part, cell, hp)
    return part


def chunks(hp):
    return [chunk_part(i + 1, cell, hp) for i, cell in enumerate(CELLS)]


def bounding_centre(part):
    points = [v.co for v in part.bm.verts]
    low = Vector(tuple(min(p[i] for p in points) for i in range(3)))
    high = Vector(tuple(max(p[i] for p in points) for i in range(3)))
    return (low + high) / 2


def place_pivots(parts):
    for part in parts:
        part.pivot = Vector((0.0, 0.0, 0.0)) if part.name == "body" else bounding_centre(part)


def build(hp, wear):
    parts = chunks(hp) if wear == DESTRUCTION else standing(hp, wear)
    place_pivots(parts)
    for index, part in enumerate(parts):
        finish_part(part, index)
    anchors = {} if wear == DESTRUCTION else dict(ANCHORS)
    return parts, anchors
