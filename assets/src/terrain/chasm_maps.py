"""The review maps for the chasm renders: a crack, a valley, a tight junction case, and the mirrored pieces. Pure Python.

Rows run north to south. check_chasm_maps.py assembles every map and requires the rows each one is meant to show.
"""

import chasm_assemble as ca


def blank(width, height):
    return [[ca.SAND] * width for _ in range(height)]


def paint(grid, kind, x0, y0, x1, y1):
    """Fill the inclusive tile rectangle; y is counted from the south, as on the map."""
    height = len(grid)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            grid[height - 1 - y][x] = kind


def rows_of(grid):
    return ["".join(row) for row in grid]


def crack_map():
    grid = blank(28, 16)
    paint(grid, ca.ROCK, 0, 0, 9, 6)
    paint(grid, ca.ROCK, 20, 9, 27, 15)
    paint(grid, ca.CHASM, 3, 9, 22, 9)
    paint(grid, ca.CHASM, 22, 3, 22, 9)
    paint(grid, ca.CHASM, 12, 5, 12, 9)
    paint(grid, ca.CHASM, 17, 6, 17, 13)
    paint(grid, ca.CHASM, 6, 4, 6, 4)
    paint(grid, ca.CHASM, 25, 6, 25, 6)
    paint(grid, ca.CHASM, 3, 12, 8, 12)
    paint(grid, ca.CHASM, 8, 13, 8, 13)
    return rows_of(grid)


def valley_map():
    grid = blank(30, 20)
    paint(grid, ca.ROCK, 24, 12, 29, 19)
    paint(grid, ca.ROCK, 0, 0, 6, 4)
    paint(grid, ca.CHASM, 4, 7, 21, 10)
    paint(grid, ca.CHASM, 18, 11, 21, 16)
    paint(grid, ca.CHASM, 10, 11, 10, 15)
    paint(grid, ca.CHASM, 4, 3, 4, 6)
    return rows_of(grid)


def junction_map():
    grid = blank(16, 13)
    paint(grid, ca.ROCK, 11, 0, 15, 5)
    paint(grid, ca.CHASM, 4, 4, 9, 8)
    paint(grid, ca.CHASM, 6, 9, 6, 11)
    paint(grid, ca.CHASM, 4, 1, 4, 3)
    paint(grid, ca.CHASM, 10, 6, 13, 6)
    return rows_of(grid)


STEP_INNER_CORNER = ["~~..", "~~~~", "..~~"]
STEP_MOUTH = ["~~~~", "..~~"]


def stamp(grid, shape, x0, y0, flipped):
    """Draw a shape with its south-west corner at (x0, y0); a flipped shape is the mirror image, so it takes the mirrored node."""
    for row, line in enumerate(reversed(shape)):
        for column, char in enumerate(line):
            if char == ca.CHASM:
                paint(grid, ca.CHASM, x0 + (len(line) - 1 - column if flipped else column), y0 + row, x0 + (len(line) - 1 - column if flipped else column), y0 + row)


def mirror_map():
    """V7a (valley edge with an inner corner) and V7b (with a crack mouth beside it), each as drawn and as its mirror image."""
    grid = blank(14, 11)
    stamp(grid, STEP_INNER_CORNER, 2, 6, False)
    stamp(grid, STEP_INNER_CORNER, 8, 6, True)
    stamp(grid, STEP_MOUTH, 2, 2, False)
    stamp(grid, STEP_MOUTH, 8, 2, True)
    return rows_of(grid)


MAPS = {"crack": crack_map, "valley": valley_map, "junction": junction_map, "mirror": mirror_map}
