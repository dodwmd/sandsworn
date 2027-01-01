"""Tessarine infantry palette, region ids and colour rules as data (no Blender imports, so checks run in plain Python).

docs/art-bible/11-tessarine.md section 3. SPAR, SCORCH, TEAM and STEEL keep the harvester_geo ids (Part.bolt and BPart.face
name them); the cloth and hide ids start at 21. HIDDEN marks faces that no camera sees (the inner face of a cloth slab against
the body): tess_infantry_uv maps them all onto one small texel patch.
"""

SPAR, SCORCH, TEAM, STEEL = 0, 6, 7, 9
CANVAS, SAGE, CORD, RUST, SALT, HIDDEN = 21, 22, 23, 24, 25, 26

HEX = {SPAR: "2C2E30", CANVAS: "96A89F", CORD: "54483A", STEEL: "7B7D7A", RUST: "6E3E2F", SAGE: "6C7258", SALT: "E4E1D3", SCORCH: "26272A", HIDDEN: "77867F"}
ROUGHNESS = {SPAR: 0.55, CANVAS: 0.95, CORD: 0.80, STEEL: 0.40, RUST: 0.85, SAGE: 0.92, SALT: 0.90, SCORCH: 0.90, HIDDEN: 0.95}
METAL = {SPAR: 0.35, STEEL: 0.85}
SOFT = (CANVAS, SAGE, CORD, SALT, HIDDEN)
SAND = {"DFBF80": 0.545, "C9A66C": 0.408, "EFD7A0": 0.75}
AMBER_HUE = (15.0, 50.0)
AMBER_SATURATION = 0.35
AMBER_VALUE = 0.55
SAND_DELTA_E_MIN = 20.0
CANVAS_DELTA_E_MAX = 3.0
VISIBLE_SCALE = 0.92
PATCH_ORIGIN = (0.935, 0.935)
PATCH_SIZE = 0.06


def hex_rgb(value):
    return tuple(int(value[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
