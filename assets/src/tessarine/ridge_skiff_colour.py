"""Tessarine palette, CIEDE2000 and the amber rule as data and pure functions (no Blender imports).

Chapter 11 section 3: the canvas base colour must stay at least 20 (CIEDE2000) from each sand hex of chapter 01, dust and
bleach on canvas may drift at most `CANVAS_DRIFT` from the base, and no baked texel outside the TEAM zone has hue 15 to 50
degrees with saturation above 0.35 and value above 0.55.
"""

import colorsys
import math

PALETTE = {
    "canvas": "96A89F", "spar": "2C2E30", "cord": "54483A", "steel": "7B7D7A",
    "rust": "6E3E2F", "sage": "6C7258", "salt": "E4E1D3", "scorch": "26272A",
}
SAND = ("DFBF80", "C9A66C", "EFD7A0")
MIN_SAND_DELTA = 20.0
CANVAS_DRIFT = 2.0
AMBER_HUE = (15.0, 50.0)
AMBER_SATURATION, AMBER_VALUE = 0.35, 0.55


def rgb(hexstr):
    return tuple(int(hexstr[i : i + 2], 16) / 255.0 for i in (0, 2, 4))


def to_linear(channel):
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def to_lab(rgb_srgb):
    r, g, b = (to_linear(c) for c in rgb_srgb)
    x = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b
    y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b
    z = 0.0193339 * r + 0.1191920 * g + 0.9503041 * b

    def f(t):
        return t ** (1 / 3) if t > 216 / 24389 else (24389 / 27 * t + 16) / 116

    fx, fy, fz = f(x / 0.95047), f(y), f(z / 1.08883)
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)


def _hue(b, a):
    angle = math.degrees(math.atan2(b, a))
    return angle + 360.0 if angle < 0 else angle


def delta_e(lab1, lab2):
    """CIEDE2000 (Sharma, Wu and Dalal) between two L*a*b* colours."""
    l1, a1, b1 = lab1
    l2, a2, b2 = lab2
    c_mean = (math.hypot(a1, b1) + math.hypot(a2, b2)) / 2
    g = 0.5 * (1 - math.sqrt(c_mean**7 / (c_mean**7 + 25**7)))
    a1p, a2p = (1 + g) * a1, (1 + g) * a2
    c1, c2 = math.hypot(a1p, b1), math.hypot(a2p, b2)
    h1, h2 = _hue(b1, a1p), _hue(b2, a2p)
    dl, dc = l2 - l1, c2 - c1
    dh = 0.0 if c1 * c2 == 0 else (h2 - h1 if abs(h2 - h1) <= 180 else h2 - h1 - math.copysign(360, h2 - h1))
    d_big_h = 2 * math.sqrt(c1 * c2) * math.sin(math.radians(dh) / 2)
    lp, cp = (l1 + l2) / 2, (c1 + c2) / 2
    hp = h1 + h2 if c1 * c2 == 0 else (h1 + h2) / 2 if abs(h1 - h2) <= 180 else (h1 + h2 + (360 if h1 + h2 < 360 else -360)) / 2
    t = 1 - 0.17 * math.cos(math.radians(hp - 30)) + 0.24 * math.cos(math.radians(2 * hp)) + 0.32 * math.cos(math.radians(3 * hp + 6)) - 0.20 * math.cos(math.radians(4 * hp - 63))
    sl = 1 + 0.015 * (lp - 50) ** 2 / math.sqrt(20 + (lp - 50) ** 2)
    sc, sh = 1 + 0.045 * cp, 1 + 0.015 * cp * t
    rt = -2 * math.sqrt(cp**7 / (cp**7 + 25**7)) * math.sin(math.radians(60 * math.exp(-(((hp - 275) / 25) ** 2))))
    return math.sqrt((dl / sl) ** 2 + (dc / sc) ** 2 + (d_big_h / sh) ** 2 + rt * (dc / sc) * (d_big_h / sh))


def hex_delta(hex_a, hex_b):
    return delta_e(to_lab(rgb(hex_a)), to_lab(rgb(hex_b)))


def canvas_dust():
    """The canvas colour pulled towards the sand mean until it sits exactly `CANVAS_DRIFT` from the base."""
    base, target = rgb(PALETTE["canvas"]), [sum(c) / len(SAND) for c in zip(*(rgb(s) for s in SAND))]
    low, high = 0.0, 1.0
    for _ in range(40):
        mid = (low + high) / 2
        mixed = tuple(b + (t - b) * mid for b, t in zip(base, target))
        if delta_e(to_lab(base), to_lab(mixed)) < CANVAS_DRIFT:
            low = mid
        else:
            high = mid
    hexstr = _mixed_hex(base, target, low)
    while hex_delta(PALETTE["canvas"], hexstr) > CANVAS_DRIFT:
        low -= 0.002
        hexstr = _mixed_hex(base, target, low)
    return hexstr


def _mixed_hex(base, target, amount):
    return "".join(f"{round((b + (t - b) * amount) * 255):02X}" for b, t in zip(base, target))


CANVAS_DUST = canvas_dust()


def is_amber(rgb_srgb):
    """True when a colour breaks the model rule: hue 15 to 50 degrees, saturation above 0.35, value above 0.55."""
    h, s, v = colorsys.rgb_to_hsv(*rgb_srgb)
    return AMBER_HUE[0] <= h * 360.0 <= AMBER_HUE[1] and s > AMBER_SATURATION and v > AMBER_VALUE


def sand_margins(hex_colour):
    return [hex_delta(hex_colour, sand) for sand in SAND]
