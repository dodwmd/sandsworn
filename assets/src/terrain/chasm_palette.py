"""Chasm palette from docs/art-bible/01-world-layer.md 1b.3 and the textures of 5.7: (base, shade, highlight) hex per albedo."""

import palette

FLOOR = ("584A38", "463B30", "625240")
WALL = ("524A42", "4A423B", "5A5249")
RIM_LIP = "8A7E70"
WALL_LIT = "4F473F"
WALL_SHADOW = "352F2A"
CRACK_FLOOR = "27221D"
FLOOR_SEAM = "4A3F33"
ROCK = "605850"

SIZES = {"chasm-floor": 512, "chasm-wall": 512, "chasm-depth": 256}
PALETTES = {"chasm-floor": FLOOR, "chasm-wall": WALL}

STRATA_LAYERS = 10
FLOOR_TILES_PER_REPEAT = 4
CRACK_BAND = (0.10, 0.19)
VALLEY_BAND = (0.43, 0.52)
RIM_BAND = (0.935, 0.985)


def luminance(code):
    red, green, blue = palette.hex_to_linear(code)
    return red * 0.2126 + green * 0.7152 + blue * 0.0722


def percent_of_rock(code):
    return 100.0 * luminance(code) / luminance(ROCK)


def saturation_value(code):
    red, green, blue = palette.hex_to_srgb(code)
    high, low = max(red, green, blue), min(red, green, blue)
    return (0.0 if high == 0 else (high - low) / high), high
