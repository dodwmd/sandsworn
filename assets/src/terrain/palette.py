"""Terrain palette from docs/art-bible/01-world-layer.md 5.2 and 5.3: (base, shade, highlight) hex per texture."""

SAND_OPEN = ("DFBF80", "C9A66C", "EFD7A0")
SAND_DUNE = ("D9B472", "B9955A", "EBCB8E")
SAND_PACKED = ("C9A872", "A8895A", "DBC090")
SAND_PAN = ("E4CDA0", "CDB387", "F0DEB8")
ROCK_BEDROCK = ("605850", "4A443E", "7A7066")
ROCK_SCREE = ("6E6458", "554C42", "867A6C")
SLAB = ("9FA7AF", "4C5258", "B4BBC1")

SIZES = {
    "sand-open": 512,
    "sand-dune": 512,
    "sand-packed": 512,
    "sand-pan": 512,
    "rock-bedrock": 512,
    "rock-scree": 512,
    "slab": 1024,
    "pit-normal": 128,
}

PALETTES = {
    "sand-open": SAND_OPEN,
    "sand-dune": SAND_DUNE,
    "sand-packed": SAND_PACKED,
    "sand-pan": SAND_PAN,
    "rock-bedrock": ROCK_BEDROCK,
    "rock-scree": ROCK_SCREE,
    "slab": SLAB,
}

GLINT_BASE = "DF8020"
GLINT_CRUST = "B87A32"
GLINT_BODY = "E3A24A"
GLINT_SPARK = "F4DFA8"
GLINT_COLD = "BFE6E8"
GLINT_SHADOW = "5A3A1C"
LEEWARD_LIP = "8C7048"
STAGE_TINTS = {"full": "DF8020", "medium": "C9742A", "thin": "B8803E", "spent": "C9A66C"}
STAGES = tuple(STAGE_TINTS)
GLINT_SIZES = {
    "glint": 1024,
    "glint-normal": 128,
    **{f"glint-mask-{stage}": 256 for stage in STAGES},
}
GLINT_TILES_PER_REPEAT = 2
SAND_HIGHLIGHT_LUMA_MARGIN = 0.9


def hex_to_srgb(code):
    return tuple(int(code[i : i + 2], 16) / 255.0 for i in (0, 2, 4))


def srgb_to_linear(value):
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def hex_luma(code):
    red, green, blue = hex_to_srgb(code)
    return red * 0.2126 + green * 0.7152 + blue * 0.0722


def hex_to_linear(code):
    return tuple(srgb_to_linear(c) for c in hex_to_srgb(code))
