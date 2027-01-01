"""Spark sites: small bright facets on the tall rosettes, a deterministic Poisson set, at most 1 in 8 of them cold (art bible 1.2).

A spark is drawn in the albedo as a pale disc at the luma cap (the cream and cold hex scaled so no pixel passes the
10 percent margin under the brightest sand highlight) and in each stage mask as a 2 by 2 block in the alpha channel:
255 for a warm spark, COLD_ALPHA for a cold one.
"""

import numpy as np

import palette
from glint_art import PEAK_LUMA, SIZE, encoded_luma

SEED = 4150
RAW_SITE_LIMIT = 700
MIN_GAP_PX = 16
TALL_ENOUGH = 0.35
RADIUS_PX = 2.4
COLD_EVERY = 10
COLD_LIMIT_DENOMINATOR = 8
COLD_ALPHA = 128
WARM_ALPHA = 255
STAGE_SHARE = {"full": 1.0, "medium": 0.7, "thin": 0.48, "spent": 0.0}
CAP_SCALE = 0.985


def capped(code):
    """The hex, scaled in sRGB so its luma sits just under the cap; the hue and saturation of the hex are kept."""
    rgb = np.array(palette.hex_to_srgb(code))
    return rgb * min(1.0, CAP_SCALE * PEAK_LUMA / float(encoded_luma(rgb)))


def too_close(grid, gap, row, column):
    cells = SIZE // gap
    for delta_row in (-1, 0, 1):
        for delta_column in (-1, 0, 1):
            for other_row, other_column in grid.get(((row // gap + delta_row) % cells, (column // gap + delta_column) % cells), ()):
                spread_row = min(abs(row - other_row), SIZE - abs(row - other_row))
                spread_column = min(abs(column - other_column), SIZE - abs(column - other_column))
                if spread_row**2 + spread_column**2 < gap**2:
                    return True
    return False


def find_sites(tall):
    """Sites as (row, column, cold) in acceptance order; every cold flag is index modulo COLD_EVERY."""
    rows, columns = np.nonzero(tall > TALL_ENOUGH)
    order = np.random.default_rng(SEED).permutation(len(rows))
    grid, sites = {}, []
    cells = SIZE // MIN_GAP_PX
    for index in order:
        row, column = int(rows[index]), int(columns[index])
        if too_close(grid, MIN_GAP_PX, row, column):
            continue
        grid.setdefault(((row // MIN_GAP_PX) % cells, (column // MIN_GAP_PX) % cells), []).append((row, column))
        sites.append((row, column, len(sites) % COLD_EVERY == COLD_EVERY - 1))
        if len(sites) == RAW_SITE_LIMIT:
            break
    return sites


def stage_sites(sites, stage, crust_grain):
    """Sites kept for a stage: a share of the full count taken where the crust grain holds longest (low threshold), so the world cover removes few of them."""
    count = round(STAGE_SHARE[stage] * len(sites))
    factor = SIZE // crust_grain.shape[0]
    threshold = [float(crust_grain[row // factor : row // factor + 2, column // factor : column // factor + 2].max()) for row, column, _ in sites]
    lowest = sorted(sorted(range(len(sites)), key=threshold.__getitem__)[:count])
    return limit_cold([sites[index] for index in lowest])


def limit_cold(sites):
    """Keep the cold flag only on the first sites, never more than 1 in 8 of the set."""
    allowed, kept = len(sites) // COLD_LIMIT_DENOMINATOR, []
    for row, column, cold in sites:
        use = cold and allowed > 0
        allowed -= int(use)
        kept.append((row, column, use))
    return kept


def paint_discs(albedo, sites):
    reach = int(np.ceil(RADIUS_PX))
    offsets = np.arange(-reach, reach + 1)
    for row, column, cold in sites:
        colour = capped(palette.GLINT_COLD if cold else palette.GLINT_SPARK)
        rows = (row + offsets) % SIZE
        columns = (column + offsets) % SIZE
        distance = np.hypot(offsets[:, None], offsets[None, :])
        coverage = np.clip(RADIUS_PX + 0.5 - distance, 0.0, 1.0)[..., None]
        patch = albedo[np.ix_(rows, columns)]
        albedo[np.ix_(rows, columns)] = patch * (1.0 - coverage) + colour * coverage
    return albedo


def alpha_blocks(sites, size):
    alpha = np.zeros((size, size), dtype=np.uint8)
    factor = SIZE // size
    block = np.arange(2)
    for row, column, cold in sites:
        alpha[np.ix_((row // factor + block) % size, (column // factor + block) % size)] = COLD_ALPHA if cold else WARM_ALPHA
    return alpha
