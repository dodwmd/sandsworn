"""Pure data for the Tessarine gale marksman (`tessarine-gale-marksman`, no Blender imports), in the shape figure_data gives the figures.

Node tree: hips (root) carries both legs and the torso; each leg carries its gaiter; the torso carries the head, the neck
cloth, the sash, the cloak (node `mantle`, the node the shared walk clip swings) and both arms; the right arm carries the
rifle, and the rifle carries the stock and the forked rest. Rotations are degrees about X (positive swings a hanging part
forward, +Y) then Y then Z, about the part's rest pivot and relative to its parent; shifts are tiles in the parent's frame.
Every series is cumulative (a lost part stays lost). `worn` lists the parts whose geometry only loses material from wear 100
to the wreck (the sun shade, the scorched cloth): their pivot-to-vertex distances may only shrink. Box is width x length x
height (chapter 00 1.3: 0.60 x 0.35 x 0.90 is length x width x height). docs/art-bible/11-tessarine.md appendix A is the brief.
"""

from figure_data import NO_SHIFT

RIFLE_X, RIFLE_Z, MUZZLE_Y = 0.13, 0.47, 0.395
MUZZLE = (RIFLE_X, MUZZLE_Y, RIFLE_Z)

MODEL = {
    "key": "tessarine/marksman",
    "id": "gale-marksman",
    "prefix": "gale_marksman",
    "faction": "tessarine",
    "entry": "tessarine/tess_marksman.py",
    "paint": "tess_marksman_paint",
    "size_class": "infantry",
    "box": (0.35, 0.60, 0.90),
    "box_tolerance": 0.05,
    "tri_target": 600,
    "hip_z": 0.44,
    "joints": {
        "hips": (0, 0, 0.44), "leg_L": (-0.06, 0, 0.44), "leg_R": (0.06, 0, 0.44), "gaiter_L": (-0.06, 0, 0.19), "gaiter_R": (0.06, 0, 0.19),
        "torso": (0, 0, 0.47), "head": (0, 0, 0.725), "neck_cloth": (0, 0, 0.725), "sash": (0, 0, 0.50), "mantle": (-0.13, 0, 0.525),
        "arm_L": (-0.095, 0, 0.70), "arm_R": (0.095, 0, 0.70), "rifle": (RIFLE_X, 0, RIFLE_Z), "stock": (RIFLE_X, -0.1, RIFLE_Z), "rest": (RIFLE_X, 0.27, 0.44),
    },
    "parent": {
        "hips": None, "leg_L": "hips", "leg_R": "hips", "gaiter_L": "leg_L", "gaiter_R": "leg_R", "torso": "hips", "head": "torso",
        "neck_cloth": "torso", "sash": "torso", "mantle": "torso", "arm_L": "torso", "arm_R": "torso", "rifle": "arm_R", "stock": "rifle", "rest": "rifle",
    },
    "anchor_owner": {"anchor_muzzle": "rifle", "smoke_cloak": "mantle"},
    "damage": {
        "leg_L": {0: (26, 0, 0, NO_SHIFT)},
        "leg_R": {0: (16, 0, 0, NO_SHIFT)},
        "torso": {60: (-3, 0, 0, NO_SHIFT), 25: (-9, 0, 0, NO_SHIFT), 0: (-20, 0, 0, NO_SHIFT)},
        "head": {60: (-3, 0, 0, NO_SHIFT), 25: (-6, 0, 0, NO_SHIFT), 0: (-6, 0, 0, NO_SHIFT)},
        "neck_cloth": {60: (-2, 0, 2, NO_SHIFT), 25: (-4, 0, 4, NO_SHIFT), 0: (-4, 0, 7, NO_SHIFT)},
        "mantle": {60: (-2, 0, 0, NO_SHIFT), 25: (-5, 0, 0, NO_SHIFT), 0: (-12, 0, 0, NO_SHIFT)},
        "arm_L": {25: (6, 0, 0, NO_SHIFT), 0: (16, 0, 0, NO_SHIFT)},
        "arm_R": {25: (10, 0, 0, NO_SHIFT), 0: (12, 0, 0, NO_SHIFT)},
        "rifle": {60: (-5, 0, 0, NO_SHIFT), 25: (-28, 0, 0, NO_SHIFT), 0: (-50, 0, 0, NO_SHIFT)},
        "stock": {0: (-8, 0, 0, NO_SHIFT)},
    },
    "gone": {"gaiter_L": {25, 0}, "gaiter_R": {25, 0}, "sash": {25, 0}, "rest": {25, 0}},
    "worn": ("head", "neck_cloth", "mantle", "sash", "gaiter_R", "torso"),
    "fire": {"rifle": (0.0, (0.0, -0.06, 0.0))},
    "walk_arms": {"arm_L": -20.0, "arm_R": 5.0},
    "walk_mantle": 12.0,
    "team_parts": ("neck_cloth", "mantle"),
}
