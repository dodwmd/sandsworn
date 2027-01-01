"""Tessarine palette, region ids and colour rules as data (no Blender imports, so checks run in plain Python).

docs/art-bible/11-tessarine.md section 3. The five ids shared with harvester_geo (SPAR is its IRON) keep its numbers,
because Part.bolt and the lathe helpers name them; tess_kit asserts the match.
"""

SPAR, SCORCH, TEAM, STEEL, ORE = 0, 6, 7, 9, 10
CANVAS, SAGE, CORD, RUST, SALT, HIDDEN, HIDDEN_TEAM = 21, 22, 23, 24, 25, 26, 27

HEX = {
    SPAR: "2C2E30",
    CANVAS: "96A89F",
    CORD: "54483A",
    STEEL: "7B7D7A",
    RUST: "6E3E2F",
    SAGE: "6C7258",
    SALT: "E4E1D3",
    SCORCH: "26272A",
    ORE: "B5B3A4",
    HIDDEN: "77867F",
}
ROUGHNESS = {SPAR: 0.55, CANVAS: 0.95, CORD: 0.80, STEEL: 0.40, RUST: 0.85, SAGE: 0.92, SALT: 0.90, SCORCH: 0.90, ORE: 0.60, TEAM: 0.95, HIDDEN: 0.95, HIDDEN_TEAM: 0.95}
METAL = {SPAR: 0.35, STEEL: 0.85}
SAND = {"DFBF80": 0.545, "C9A66C": 0.408, "EFD7A0": 0.75}
TEAM_GREY = 0.60
WRECK_TEAM_GREY = (0.03, 0.09)
CANVAS_BAKE_LIFT = 1.44
IRON_DUST = 0.2
AMBER_HUE = (15.0, 50.0)
AMBER_SATURATION = 0.35
AMBER_VALUE = 0.55
SAND_DELTA_E_MIN = 20.0
HIDDEN_REGIONS = (HIDDEN, HIDDEN_TEAM)


def hex_rgb(value):
    return tuple(int(value[i : i + 2], 16) / 255.0 for i in (0, 2, 4))


def hue_saturation_value(rgb):
    high, low = max(rgb), min(rgb)
    spread = high - low
    if spread == 0:
        return 0.0, 0.0, high
    r, g, b = rgb
    if high == r:
        hue = ((g - b) / spread) % 6
    elif high == g:
        hue = (b - r) / spread + 2
    else:
        hue = (r - g) / spread + 4
    return hue * 60.0, spread / high, high


def is_amber(rgb):
    hue, saturation, value = hue_saturation_value(rgb)
    return AMBER_HUE[0] <= hue <= AMBER_HUE[1] and saturation > AMBER_SATURATION and value > AMBER_VALUE
