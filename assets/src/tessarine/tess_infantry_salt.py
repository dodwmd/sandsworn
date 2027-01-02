"""Salt white share of the baked albedo (chapter 11 section 3: seam tape and hatch numerals only, at most 3% of the surface).

A non-TEAM texel is salt when its pre-AO colour is nearest to the salt swatch among the palette colours (CIE Lab distance). The
share is read under both weightings of tess_infantry_value (camera-visible area and surface area), at wear 100, 60 and 25.
"""

import numpy as np

import tess_infantry_color as color
import tess_infantry_maps_check as maps
import tess_infantry_palette as pal
import tess_infantry_value as value

SALT_SHARE_MAX = 0.03
GATED_STATES = (100, 60, 25)
PALETTE = list(pal.HEX)
PALETTE_LAB = color.to_lab(np.array([pal.hex_rgb(pal.HEX[region]) for region in PALETTE]))


def nearest_is_salt(rgb):
    """Per texel of an (h, w, 3) sRGB image: whether the salt swatch is the nearest palette colour."""
    distance = np.linalg.norm(color.to_lab(rgb)[..., None, :] - PALETTE_LAB, axis=-1)
    return np.array(PALETTE)[distance.argmin(axis=-1)] == pal.SALT


def pre_ao_rgb(glb):
    factor = 1.0 - value.AO_STRENGTH * (1.0 - maps.occlusion(glb))
    return np.clip(maps.base_colour(glb) / factor[..., None], 0.0, 1.0)


def salt_image(glb):
    """(128, 128) 1.0 on salt texels outside the TEAM zone, else 0.0."""
    team_zone = maps.uv_mask(maps.chosen_uvs(glb, list(glb.parts().values()), team=True))
    return (nearest_is_salt(pre_ao_rgb(glb)) & ~team_zone).astype(float)


def salt_shares(parts):
    """Salt share of the surface under each weighting, from parts sampled on a salt image."""
    return {weighting: value.share(parts, weighting, lambda samples: samples > 0.5) for weighting in (value.GATED, value.INFO)}


def share_problems(shares, label):
    return [f"{label}: salt white is {100 * share:.1f}% of the surface ({weighting} weighting), over {100 * SALT_SHARE_MAX:.0f}%" for weighting, share in shares.items() if share > SALT_SHARE_MAX]


def salt_problems(glb, wear, label, footprint):
    shares = salt_shares(value.sampled(footprint, salt_image(glb)))
    print(f"SALT_SHARE {label} " + " ".join(f"{weighting} {100 * share:.2f}%" for weighting, share in shares.items()))
    return share_problems(shares, label) if wear in GATED_STATES else []
