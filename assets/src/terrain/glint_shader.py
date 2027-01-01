"""What the terrain shader does with a glint stage mask, as the numpy reference the renders and the checks use.

Per fragment, with p the world position in tiles (x east, y south) and the stage of the tile (vertex colour):
  threshold  = mask G                      per-texel crust grain, 0 holds longest
  level      = STAGE_LEVELS base + gain * (world_noise(p, LEVEL_SEED) - 0.5)
  cover      = smoothstep(threshold - COVER_SOFT, threshold + COVER_SOFT, level)
  wear       = mask B * stage_wear(world_noise(p, PATH_SEED), world_noise(p, STAIN_SEED))
  crystal    = mask R * cover                lit height as a fraction of 0.12 tile
  spark      = (mask A > 0) * cover          warm at 255, cold at 128
The mask repeats every 2 tiles, so the large breakup (how much crust stays, where the holes and wear paths run) comes only
from world_noise and never repeats; the mask carries per-texel detail. world_noise is fractal value noise on an integer
lattice hash, bit exact between numpy and a shader that does the same uint32 arithmetic.
"""

import numpy as np

import palette
from glint_art import LUMA_WEIGHTS, shoulder
from glint_sparks import COLD_ALPHA, capped
from periodic import smoothstep

TILE_PX = 128
LEVEL_SEED, PATH_SEED, STAIN_SEED = 1501, 1502, 1503
OCTAVES = ((0.5, 0.55), (1.0, 0.3), (2.0, 0.15))
NOISE_CONTRAST = 2.2
COVER_SOFT = 0.06
STAGE_LEVELS = {"full": (1.0, 0.0), "medium": (0.85, 1.3), "thin": (0.36, 1.6), "spent": (-1.0, 0.0)}
PATH_WIDTH = 0.02
WEAR_DARKENING = 0.22
STAIN_SHARE = 0.55
HASH_X, HASH_Y, HASH_SEED, HASH_MIX = 374761393, 668265263, 2246822519, 1274126177


def lattice(ix, iy, seed):
    """Uint32 hash of an integer lattice point as a float in [0, 1)."""
    h = ix.astype(np.uint32) * np.uint32(HASH_X) + iy.astype(np.uint32) * np.uint32(HASH_Y) + np.uint32(seed * HASH_SEED % 2**32)
    h = (h ^ (h >> np.uint32(13))) * np.uint32(HASH_MIX)
    h ^= h >> np.uint32(16)
    return (h >> np.uint32(8)).astype(np.float32) / np.float32(1 << 24)


def value_noise(x, y, seed):
    ix, iy = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    fx, fy = smoothstep(0.0, 1.0, x - ix), smoothstep(0.0, 1.0, y - iy)
    top = lattice(ix, iy, seed) * (1.0 - fx) + lattice(ix + 1, iy, seed) * fx
    bottom = lattice(ix, iy + 1, seed) * (1.0 - fx) + lattice(ix + 1, iy + 1, seed) * fx
    return top * (1.0 - fy) + bottom * fy


def world_noise(x, y, seed):
    total = sum(weight * value_noise(x * frequency, y * frequency, seed + octave) for octave, (frequency, weight) in enumerate(OCTAVES))
    return np.clip(0.5 + NOISE_CONTRAST * (total / sum(weight for _, weight in OCTAVES) - 0.5), 0.0, 1.0)


def world_fields(origin_tiles, shape_px):
    """The three world fields at TILE_PX per tile for a rectangle starting at origin_tiles (x, y), shape_px (rows, columns)."""
    x = origin_tiles[0] + (np.arange(shape_px[1], dtype=np.float32)[None, :] + 0.5) / TILE_PX
    y = origin_tiles[1] + (np.arange(shape_px[0], dtype=np.float32)[:, None] + 0.5) / TILE_PX
    return {"level": world_noise(x, y, LEVEL_SEED), "path": world_noise(x, y, PATH_SEED), "stain": world_noise(x, y, STAIN_SEED)}


def path_strength(field, levels, width):
    along = np.zeros_like(field)
    for level in levels:
        along = np.maximum(along, 1.0 - smoothstep(0.0, width, np.abs(field - level)))
    return along


def stage_wear(stage, fields):
    path = fields["path"]
    if stage == "medium":
        return 0.8 * path_strength(path, (0.5,), PATH_WIDTH)
    if stage == "thin":
        return 0.9 * path_strength(path, (0.5, 0.4), 1.4 * PATH_WIDTH)
    if stage == "spent":
        return np.maximum(0.35 * smoothstep(0.4, 0.62, fields["stain"]), 0.6 * path_strength(path, (0.5, 0.4), PATH_WIDTH))
    return np.zeros_like(path)


def crust_cover(threshold, stage, fields):
    base, gain = STAGE_LEVELS[stage]
    level = base + gain * (fields["level"] - 0.5)
    return smoothstep(threshold - COVER_SOFT, threshold + COVER_SOFT, level)


def relief_ratio(albedo):
    """Albedo luma over its mean: the relief the stage vertex colour carries."""
    luma = albedo @ LUMA_WEIGHTS
    return luma / luma.mean()


def stage_tinted(relief, stage):
    """The stage hex times the relief, rolled through the albedo luma shoulder so no pixel passes the luma cap."""
    stage_rgb = np.array(palette.hex_to_srgb(palette.STAGE_TINTS[stage]))
    return shoulder(np.clip(stage_rgb * relief[..., None], 0.0, 1.0)) * 255.0


def spark_colours(alpha):
    warm, cold = (capped(code) * 255.0 for code in (palette.GLINT_SPARK, palette.GLINT_COLD))
    return np.where((alpha == COLD_ALPHA)[..., None], cold, warm)


def stage_ground(sand, relief, mask, stage, fields):
    """One tile area at TILE_PX per tile: sand, tinted albedo where the crust stands, wear, sparks. Returns (RGB float 0..255, cover)."""
    weights = mask.astype(np.float32) / 255.0
    cover = crust_cover(weights[..., 1], stage, fields)
    wear = (weights[..., 2] * stage_wear(stage, fields))[..., None]
    covered = cover[..., None]
    ground = sand * (1.0 - covered) + stage_tinted(relief, stage) * covered
    if stage == "spent":
        stain = np.array(palette.hex_to_srgb(palette.STAGE_TINTS["spent"])) * 255.0
        return ground * (1.0 - STAIN_SHARE * wear) + stain * STAIN_SHARE * wear, cover
    ground = ground * (1.0 - WEAR_DARKENING * wear * covered)
    spark = ((mask[..., 3] > 0) * cover)[..., None]
    return ground * (1.0 - spark) + spark_colours(mask[..., 3]) * spark, cover
