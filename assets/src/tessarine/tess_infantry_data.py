"""Pure data for the Tessarine infantry model (no Blender imports), in the shape figure_data gives the Meridian figures.

Node tree: hips (root) carries both legs and the torso; the torso carries the coat, the head, the shoulder mantle, the chest
flap, the sash, the pack and both arms; the pack carries the bedroll and the water-skin; the rifle hangs from the arm that
holds it. Rotations are degrees about X (positive swings a hanging part forward, +Y) then Y then Z, about the part's rest
pivot and relative to its parent; shifts are tiles in the parent's frame. Every series is cumulative (a lost part stays lost).
`worn` lists the parts whose geometry only loses material from wear 100 to the wreck (torn hems, scorched stubs): their
pivot-to-vertex distances may only shrink. docs/art-bible/11-tessarine.md section C is the brief.
"""

from figure_data import NO_SHIFT

MODEL = {
    "key": "tessarine/infantry",
    "id": "infantry",
    "prefix": "infantry",
    "faction": "tessarine",
    "entry": "tessarine/tess_infantry.py",
    "paint": "tess_infantry_paint",
    "size_class": "infantry",
    "box": (0.40, 0.48, 0.90),
    "ao_strength": 0.15,
    "hip_z": 0.44,
    "joints": {
        "hips": (0, 0, 0.44), "leg_L": (-0.085, 0, 0.44), "leg_R": (0.085, 0, 0.44), "torso": (0, 0, 0.47), "coat": (0, 0, 0.47),
        "head": (0, 0, 0.725), "mantle": (0, 0, 0.725), "chest_flap": (0, 0.115, 0.60), "sash": (0, 0, 0.52), "backpack": (0, -0.125, 0.62),
        "bedroll": (0, -0.20, 0.36), "water_skin": (-0.05, -0.20, 0.30), "arm_L": (-0.125, 0, 0.70), "arm_R": (0.125, 0, 0.70),
        "rifle": (0.17, 0, 0.46),
    },
    "parent": {
        "hips": None, "leg_L": "hips", "leg_R": "hips", "torso": "hips", "coat": "torso", "head": "torso", "mantle": "torso",
        "chest_flap": "torso", "sash": "torso", "backpack": "torso", "bedroll": "backpack", "water_skin": "backpack",
        "arm_L": "torso", "arm_R": "torso", "rifle": "arm_R",
    },
    "anchor_owner": {"anchor_muzzle": "rifle", "smoke_pack": "backpack"},
    "damage": {
        "leg_L": {0: (26, 0, 0, NO_SHIFT)},
        "leg_R": {0: (16, 0, 0, NO_SHIFT)},
        "torso": {60: (-3, 0, 0, NO_SHIFT), 25: (-9, 0, 0, NO_SHIFT), 0: (-32, 0, 0, NO_SHIFT)},
        "head": {60: (-3, 0, 0, NO_SHIFT), 25: (-6, 0, 0, NO_SHIFT), 0: (-8, 0, 0, NO_SHIFT)},
        "mantle": {60: (-3, 0, 2, NO_SHIFT), 25: (-8, 0, 5, NO_SHIFT), 0: (-14, 0, 9, NO_SHIFT)},
        "chest_flap": {60: (-2, 0, 0, NO_SHIFT), 25: (-5, 0, 0, NO_SHIFT), 0: (-9, 0, 0, NO_SHIFT)},
        "backpack": {25: (-4, 0, 0, NO_SHIFT), 0: (-12, 0, 3, NO_SHIFT)},
        "bedroll": {60: (-7, 0, 0, NO_SHIFT)},
        "arm_L": {25: (6, 0, 0, NO_SHIFT), 0: (46, 0, 0, NO_SHIFT)},
        "arm_R": {25: (10, 0, 0, NO_SHIFT), 0: (12, 0, 0, NO_SHIFT)},
        "rifle": {60: (-5, 0, 0, NO_SHIFT), 25: (-28, 0, 0, NO_SHIFT), 0: (-50, 0, 0, NO_SHIFT)},
    },
    "gone": {"water_skin": {60, 25, 0}, "bedroll": {25, 0}, "sash": {25, 0}, "coat": {0}},
    "worn": ("coat", "mantle", "chest_flap", "backpack"),
    "fire": {"rifle": (0.0, (0.0, -0.06, 0.0))},
    "walk_arms": {"arm_L": -20.0, "arm_R": 5.0},
    "walk_mantle": 25.0,
    "team_parts": ("mantle", "chest_flap", "backpack"),
}
