"""Glint albedo from the rendered fields: salt-pan crust, rosette relief, leeward lip, baked sun and shadow.

All maths is periodic (periodic.py). Heights are in tiles; one repeat is two tiles, so a texel is 2 / 1024 tile.
The sun is the terrain bake sun: south-west, 50 degrees (art bible 6.3).
"""

import math

import numpy as np

import palette
from bake import SUN_AZIMUTH, SUN_ELEVATION, linear_to_srgb, lift_to_floor
from periodic import blur, dilate, gradient, smear_east, smoothstep
from salt_pan import plates

SIZE = palette.GLINT_SIZES["glint"]
TEXEL_TILES = palette.GLINT_TILES_PER_REPEAT / SIZE
PLATE_CELLS = 5
PLATE_SEED = 415
PLATE_JITTER = 0.85
ROSETTE_TILES = 0.12
RELIEF = 0.6
AMBIENT = 0.32
CRACK_EDGE_PX = (2.6, 6.0)
SEAM_WIDTH_SCALE = (0.65, 1.25)
SEAM_DARKNESS = (0.7, 0.95)
CURL_REACH_PX = 28
FACET_BASE = 0.85
LIP_LENGTH_PX = 9
LIP_DARKENING = 0.72
LIP_HEIGHT_TILES = 0.003
SHADOW_STEPS = 30
SHADOW_STRIDE_PX = 2
SUN_TOWARD = np.array([math.cos(SUN_ELEVATION) * math.cos(SUN_AZIMUTH), -math.cos(SUN_ELEVATION) * math.sin(SUN_AZIMUTH), math.sin(SUN_ELEVATION)])
RAMP_STOPS = (0.0, 0.3, 0.6, 0.86)
RAMP_HEX = (palette.GLINT_SHADOW, palette.GLINT_CRUST, palette.GLINT_BASE, palette.GLINT_BODY)
LUMA_WEIGHTS = np.array([0.2126, 0.7152, 0.0722])
SAND_HIGHLIGHT_LUMA = max(palette.hex_luma(codes[2]) for name, codes in palette.PALETTES.items() if name.startswith("sand"))
PEAK_LUMA = palette.SAND_HIGHLIGHT_LUMA_MARGIN * SAND_HIGHLIGHT_LUMA
SHOULDER_START = 0.7


class Pan:
    """Masks of the cracked crust, derived once from the plates, the hairline fields and the macro noise."""

    def __init__(self, hairline, macro):
        self.edge_px, self.plate = plates(SIZE, PLATE_CELLS, PLATE_SEED, PLATE_JITTER)
        self.seam_width = SEAM_WIDTH_SCALE[0] + (SEAM_WIDTH_SCALE[1] - SEAM_WIDTH_SCALE[0]) * smoothstep(0.35, 0.65, macro[..., 2])
        self.seam_darkness = SEAM_DARKNESS[0] + (SEAM_DARKNESS[1] - SEAM_DARKNESS[0]) * smoothstep(0.3, 0.7, macro[..., 0] * 0.5 + self.plate * 0.5)
        self.crack = 1.0 - smoothstep(CRACK_EDGE_PX[0] * self.seam_width, CRACK_EDGE_PX[1] * self.seam_width, self.edge_px)
        near = dilate(self.crack, CURL_REACH_PX)
        self.curl = smoothstep(CRACK_EDGE_PX[1], 9.0, self.edge_px) * (1.0 - smoothstep(13.0, 30.0, self.edge_px)) * near
        coarse = 1.0 - smoothstep(0.0, 0.03, hairline[..., 0])
        fine = 1.0 - smoothstep(0.0, 0.04, hairline[..., 1])
        self.hairline = np.maximum(coarse * smoothstep(0.48, 0.58, macro[..., 2]), fine * smoothstep(0.55, 0.65, macro[..., 0]))
        self.lip = np.clip(smear_east(self.crack, LIP_LENGTH_PX) - self.crack, 0.0, 1.0)


def crust_tone(pan, macro):
    tone = 0.3 + (pan.plate - 0.5) * 0.3 + (macro[..., 0] - 0.5) * 0.2 + (macro[..., 1] - 0.5) * 0.1
    return tone - 0.15 * pan.hairline


def rosette_height(pan, rosette):
    faceted = rosette[..., 0] * (FACET_BASE + rosette[..., 2] - 0.5)
    return faceted * smoothstep(CRACK_EDGE_PX[1], 12.0, pan.edge_px)


def tone_field(pan, macro, rosette):
    height = rosette_height(pan, rosette)
    crystal = smoothstep(0.03, 0.2, height)
    crystal_tone = 0.58 + 0.42 * np.clip(height, 0.0, 1.0) + (rosette[..., 1] - 0.5) * 0.1
    tone = crust_tone(pan, macro) * (1.0 - crystal) + crystal_tone * crystal
    return tone * (1.0 - pan.seam_darkness * pan.crack)


def height_field(pan, macro, rosette):
    base = -0.010 * pan.crack + 0.005 * pan.curl - 0.003 * pan.hairline + (macro[..., 1] - 0.5) * 0.006
    return base + LIP_HEIGHT_TILES * pan.lip + ROSETTE_TILES * rosette_height(pan, rosette)


def horizon_shadow(height):
    """Directional shadow towards the sun: how far a neighbour up the sun ray stands above the ray from this texel."""
    blocked = np.zeros_like(height)
    for step in range(1, SHADOW_STEPS + 1):
        offset = step * SHADOW_STRIDE_PX
        neighbour = np.roll(np.roll(height, offset, axis=1), -offset, axis=0)
        distance = offset * math.sqrt(2.0) * TEXEL_TILES
        blocked = np.maximum(blocked, neighbour - height - distance * math.tan(SUN_ELEVATION))
    return smoothstep(0.0, 0.012, blocked)


def lit_factor(height):
    east, south = (slope / TEXEL_TILES * RELIEF for slope in gradient(height))
    normal = np.stack([-east, -south, np.ones_like(east)], axis=-1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    lambert = np.clip(normal @ SUN_TOWARD / SUN_TOWARD[2], 0.0, 1.8)
    cavity = 1.0 - 0.7 * smoothstep(0.0, 0.012, blur(height, 12.0) - height)
    return AMBIENT * cavity + (1.0 - AMBIENT) * lambert * (1.0 - 0.8 * horizon_shadow(height))


def ramp_linear(tone):
    stops = np.array([palette.hex_to_linear(code) for code in RAMP_HEX])
    clipped = np.clip(tone, 0.0, 1.0)
    return np.stack([np.interp(clipped, RAMP_STOPS, stops[:, channel]) for channel in range(3)], axis=-1)


def encoded_luma(encoded):
    return encoded @ LUMA_WEIGHTS


def shoulder(encoded):
    """Roll luma above SHOULDER_START smoothly into the peak, scaling all channels together so the hue stays on the ramp."""
    luma = encoded_luma(encoded)[..., None]
    span = PEAK_LUMA * 0.985 - SHOULDER_START
    rolled = SHOULDER_START + span * np.tanh(np.maximum(luma - SHOULDER_START, 0.0) / span)
    return encoded * np.where(luma > SHOULDER_START, rolled / np.maximum(luma, 1e-6), 1.0)


def albedo_encoded(fields):
    hairline, rosette, macro = fields["hairline"], fields["rosette"], fields["macro"]
    pan = Pan(hairline, macro)
    height = height_field(pan, macro, rosette)
    lit = lit_factor(height) * (1.0 - (1.0 - LIP_DARKENING) * pan.lip)
    linear = ramp_linear(tone_field(pan, macro, rosette)) * lit[..., None]
    return lift_to_floor(shoulder(linear_to_srgb(linear))), height, pan
