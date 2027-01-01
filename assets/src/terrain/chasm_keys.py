"""Chasm tile keys and the piece table of docs/art-bible/01-world-layer.md 1b.2 and 1b.5. Pure Python, no Blender.

Sides are indexed E, N, W, S as 0..3 (counter-clockwise from east). Diagonal i lies between side i and side i+1:
NE, NW, SW, SE. A key is the 8-neighbour mask plus the variant of every chasm side neighbour (0 none, 1 crack, 2 valley).
Rotation r turns the authored piece r quarter turns counter-clockwise; a mirror flips x before the rotation.
"""

from itertools import product
from typing import NamedTuple

from chasm_noise import hash01

SIDE_VECTORS = ((1, 0), (0, 1), (-1, 0), (0, -1))
DIAGONAL_VECTORS = ((1, 1), (-1, 1), (-1, -1), (1, -1))
NONE, CRACK, VALLEY = 0, 1, 2
HASH_VARIANTS = {"straight": 2, "edge": 2}


class Key(NamedTuple):
    sides: tuple
    diagonals: tuple
    variants: tuple

    @property
    def mask(self):
        return (self.sides, self.diagonals)


class Placement(NamedTuple):
    row: str
    piece: object
    rotation: int
    mirror: bool


def is_valley_mask(sides, diagonals):
    return any(sides[i] and sides[(i + 1) % 4] and diagonals[i] for i in range(4))


def variant_name(key):
    return "valley" if is_valley_mask(key.sides, key.diagonals) else "crack"


def tile_variant(chasm, x, y):
    """0 for ground, otherwise CRACK or VALLEY from the 2 by 2 block test; chasm(x, y) is the tile state."""
    if not chasm(x, y):
        return NONE
    for i in range(4):
        sx, sy = SIDE_VECTORS[i]
        tx, ty = SIDE_VECTORS[(i + 1) % 4]
        dx, dy = DIAGONAL_VECTORS[i]
        if chasm(x + sx, y + sy) and chasm(x + tx, y + ty) and chasm(x + dx, y + dy):
            return VALLEY
    return CRACK


def neighbour_variants(sides, diagonals):
    """Per chasm side, the set of variants its tile can take over the three tiles two steps out."""
    ring = {(0, 0): True}
    for i in range(4):
        ring[SIDE_VECTORS[i]] = sides[i]
        ring[DIAGONAL_VECTORS[i]] = diagonals[i]
    options = []
    for i in range(4):
        if not sides[i]:
            options.append((NONE,))
            continue
        sx, sy = SIDE_VECTORS[i]
        px, py = -sy, sx
        found = set()
        for outer in product((False, True), repeat=3):
            grid = dict(ring)
            for step, state in zip((-1, 0, 1), outer, strict=True):
                grid[(2 * sx + step * px, 2 * sy + step * py)] = state
            found.add(tile_variant(lambda x, y, grid=grid: grid.get((x, y), False), sx, sy))
        options.append(tuple(sorted(found)))
    return options


def reachable_keys():
    keys = []
    for bits in range(256):
        sides = tuple(bool(bits >> i & 1) for i in range(4))
        diagonals = tuple(bool(bits >> (4 + i) & 1) for i in range(4))
        keys += [Key(sides, diagonals, variants) for variants in product(*neighbour_variants(sides, diagonals))]
    return keys


def classify_crack(sides):
    count = sum(sides)
    if count == 0:
        return Placement("C1", "isolated", 0, False)
    if count == 1:
        return Placement("C2", "end_cap", sides.index(True), False)
    if count == 4:
        return Placement("C6", "cross", 0, False)
    if count == 3:
        return Placement("C5", "t", (sides.index(False) - 3) % 4, False)
    if sides[0] == sides[2]:
        return Placement("C3", "straight", 0 if sides[0] else 1, False)
    return Placement("C4", "corner", next(i for i in range(4) if sides[i] and sides[(i + 1) % 4]), False)


def classify_four_sided_valley(key):
    missing = [i for i in range(4) if not key.diagonals[i]]
    if not missing:
        return Placement("V1", "interior", 0, False)
    if len(missing) == 1:
        return Placement("V2", "inner_corner", missing[0], False)
    if len(missing) == 3:
        return Placement("V5", None, 0, False)
    first, second = missing
    if (second - first) % 4 == 2:
        return Placement("V4", None, 0, False)
    shared = (first + 1) % 4 if (first + 1) % 4 == second else (second + 1) % 4
    return Placement("V3", "crack_mouth", shared, False)


def classify_three_sided_valley(key):
    opening = key.sides.index(False)
    rotation = (opening - 3) % 4
    far = [(opening + 1) % 4, (opening + 2) % 4]
    missing = [d for d in far if not key.diagonals[d]]
    if not missing:
        return Placement("V6", "edge", rotation, False)
    mirror = missing[0] == far[1]
    beside = (opening + 1) % 4 if not mirror else (opening + 3) % 4
    if key.variants[beside] == CRACK:
        return Placement("V7b", "edge_mouth", rotation, mirror)
    return Placement("V7a", "edge_inner_corner", rotation, mirror)


def classify(key):
    sides = key.sides
    if not is_valley_mask(sides, key.diagonals):
        return classify_crack(sides)
    count = sum(sides)
    if count == 4:
        return classify_four_sided_valley(key)
    if count == 3:
        return classify_three_sided_valley(key)
    return Placement("V9", "outer_corner", next(i for i in range(4) if sides[i] and sides[(i + 1) % 4]), False)


def key_at(chasm, x, y):
    sides = tuple(bool(chasm(x + dx, y + dy)) for dx, dy in SIDE_VECTORS)
    diagonals = tuple(bool(chasm(x + dx, y + dy)) for dx, dy in DIAGONAL_VECTORS)
    variants = tuple(tile_variant(chasm, x + dx, y + dy) for dx, dy in SIDE_VECTORS)
    return Key(sides, diagonals, variants)


def hash_variant(piece, x, y):
    return int(hash01(7, x, y) * HASH_VARIANTS.get(piece, 1))
