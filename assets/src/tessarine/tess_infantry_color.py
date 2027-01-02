"""sRGB to CIE Lab and CIEDE2000 (numpy only), for the sand-contrast rule of chapter 11 section 3."""

import numpy as np

WHITE = np.array([0.95047, 1.0, 1.08883])
SRGB_TO_XYZ = np.array([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]])
POW7 = 25.0**7
LUMINANCE = np.array([0.2126, 0.7152, 0.0722])


def to_linear(rgb):
    rgb = np.asarray(rgb, float)
    return np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)


def to_srgb(linear):
    return np.where(linear <= 0.0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - 0.055)


def luminance(rgb):
    return to_linear(rgb) @ LUMINANCE


def to_lab(rgb):
    xyz = (to_linear(rgb) @ SRGB_TO_XYZ.T) / WHITE
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], axis=-1)


def chroma_hue(a, b, g):
    ap = (1 + g) * a
    return np.hypot(ap, b), np.degrees(np.arctan2(b, ap)) % 360


def mean_hue(h1, h2, product):
    total = h1 + h2
    mean = np.where(np.abs(h1 - h2) <= 180, total / 2, np.where(total < 360, (total + 360) / 2, (total - 360) / 2))
    return np.where(product == 0, total, mean)


def hue_difference(h1, h2, product):
    dh = h2 - h1
    dh = np.where(dh > 180, dh - 360, np.where(dh < -180, dh + 360, dh))
    return np.where(product == 0, 0.0, dh)


def delta_e_2000(lab1, lab2):
    l1, a1, b1 = (lab1[..., i] for i in range(3))
    l2, a2, b2 = (lab2[..., i] for i in range(3))
    cbar0 = (np.hypot(a1, b1) + np.hypot(a2, b2)) / 2
    g = 0.5 * (1 - np.sqrt(cbar0**7 / (cbar0**7 + POW7)))
    c1, h1 = chroma_hue(a1, b1, g)
    c2, h2 = chroma_hue(a2, b2, g)
    product = c1 * c2
    dhp = 2 * np.sqrt(product) * np.sin(np.radians(hue_difference(h1, h2, product)) / 2)
    lbar, cbar, hbar = (l1 + l2) / 2, (c1 + c2) / 2, mean_hue(h1, h2, product)
    t = 1 - 0.17 * np.cos(np.radians(hbar - 30)) + 0.24 * np.cos(np.radians(2 * hbar)) + 0.32 * np.cos(np.radians(3 * hbar + 6)) - 0.20 * np.cos(np.radians(4 * hbar - 63))
    sl = 1 + 0.015 * (lbar - 50) ** 2 / np.sqrt(20 + (lbar - 50) ** 2)
    sc, sh = 1 + 0.045 * cbar, 1 + 0.015 * cbar * t
    rt = -np.sin(np.radians(60 * np.exp(-(((hbar - 275) / 25) ** 2)))) * 2 * np.sqrt(cbar**7 / (cbar**7 + POW7))
    dc, dl = (c2 - c1) / sc, (l2 - l1) / sl
    return np.sqrt(dl**2 + dc**2 + (dhp / sh) ** 2 + rt * dc * (dhp / sh))


def hue_saturation_value(image):
    """Hue (degrees), saturation and value of sRGB floats shaped (..., 3)."""
    image = np.asarray(image, float)
    high, low = image.max(axis=-1), image.min(axis=-1)
    spread = np.maximum(high - low, 1e-12)
    r, g, b = image[..., 0], image[..., 1], image[..., 2]
    hue = np.where(high == r, ((g - b) / spread) % 6, np.where(high == g, (b - r) / spread + 2, (r - g) / spread + 4)) * 60.0
    return hue, np.where(high > 0, (high - low) / np.maximum(high, 1e-12), 0.0), high
