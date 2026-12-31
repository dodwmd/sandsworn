"""Pure data for the two Meridian infantry models (no Blender imports, so checks and tools can import it).

Both figures share one node tree shape: hips (root) carries the legs and the torso; the torso carries head, mantle,
backpack, arms and the carried item. Rotations are degrees about X (positive swings a hanging limb forward, +Y) then
Y then Z, about the part's rest pivot and relative to its parent; shifts are tiles in the parent's frame. Every
series is cumulative: from wear 100 to the wreck no value shrinks or flips, a lost part stays lost.
"""

STATE_ORDER = (100, 60, 25, 0)
STATE_FILES = {100: "", 60: "-wear60", 25: "-wear25", 0: "-wreck"}
NO_SHIFT = (0.0, 0.0, 0.0)

FRAME_COUNT = 8
LEG_SWING_DEG = 18.0
CYCLE_DISTANCE_PER_SWING = 4.0

TARGET_MEAN = {100: 0.20, 60: 0.40, 25: 0.55, 0: 0.78}
BANDS = {100: (0.10, 0.30), 60: (0.35, 0.50), 25: (0.50, 0.60), 0: (0.65, 0.90)}
TEAM_DROP = 0.12
TEAM_DROP_MIN = 0.10
NOISE_SPAN = 0.16
HEIGHT_SLOPE = 0.06

INFANTRY = {
    "id": "infantry",
    "prefix": "infantry",
    "size_class": "infantry",
    "box": (0.40, 0.48, 0.90),
    "hip_z": 0.44,
    "parent": {
        "hips": None, "leg_L": "hips", "leg_R": "hips", "torso": "hips", "head": "torso", "mantle": "torso",
        "backpack": "torso", "shoulder_plate": "torso", "arm_L": "torso", "arm_R": "torso", "rifle": "torso",
        "marker": None,
    },
    "anchor_owner": {"anchor_muzzle": "rifle", "smoke_torso": "torso", "smoke_pack": "backpack"},
    "damage": {
        "hips": {0: (0, 0, 0, (0.0, 0.0, -0.2))},
        "leg_L": {0: (26, 0, 0, NO_SHIFT)},
        "leg_R": {0: (16, 0, 0, NO_SHIFT)},
        "torso": {60: (-4, 0, 0, NO_SHIFT), 25: (-12, 0, 0, NO_SHIFT), 0: (-38, 0, 0, NO_SHIFT)},
        "head": {60: (-3, 0, 0, NO_SHIFT), 25: (-6, 0, 0, NO_SHIFT), 0: (-8, 0, 0, NO_SHIFT)},
        "mantle": {60: (-3, 0, 2, NO_SHIFT), 25: (-8, 0, 5, NO_SHIFT), 0: (-14, 0, 9, NO_SHIFT)},
        "backpack": {25: (-4, 0, 0, NO_SHIFT), 0: (-12, 0, 3, NO_SHIFT)},
        "arm_L": {25: (6, 0, 0, NO_SHIFT), 0: (46, 0, 0, NO_SHIFT)},
        "arm_R": {25: (10, 0, 0, NO_SHIFT), 0: (22, 0, 0, NO_SHIFT)},
        "rifle": {60: (-5, 0, 0, NO_SHIFT), 25: (-18, 0, 0, NO_SHIFT), 0: (-36, 0, 0, NO_SHIFT)},
    },
    "gone": {"shoulder_plate": {25, 0}},
    "added": {"marker": {0}},
    "fire": {"rifle": (0.0, (0.0, -0.03, 0.0))},
    "walk_arms": {"arm_L": -20.0, "arm_R": 5.0},
    "walk_mantle": 4.0,
}

GUARD = {
    "id": "meridian-rampart-guard",
    "prefix": "meridian_rampart_guard",
    "size_class": "infantry",
    "box": (0.45, 0.50, 0.92),
    "hip_z": 0.44,
    "parent": {
        "hips": None, "leg_L": "hips", "leg_R": "hips", "torso": "hips", "head": "torso", "backpack": "torso",
        "arm_L": "torso", "arm_R": "torso", "shield": "hips",
    },
    "anchor_owner": {"anchor_muzzle": "shield", "smoke_torso": "torso", "smoke_shield": "shield"},
    "damage": {
        "hips": {0: (0, 0, 0, (0.0, 0.0, -0.26))},
        "leg_L": {0: (24, 0, 0, NO_SHIFT)},
        "leg_R": {0: (16, 0, 0, NO_SHIFT)},
        "torso": {60: (-3, 0, 0, NO_SHIFT), 25: (-9, 0, 0, NO_SHIFT), 0: (-34, 0, 0, NO_SHIFT)},
        "head": {60: (-3, 0, 0, NO_SHIFT), 25: (-6, 0, 0, NO_SHIFT), 0: (-8, 0, 0, NO_SHIFT)},
        "backpack": {25: (-4, 0, 0, NO_SHIFT), 0: (-12, 0, 3, NO_SHIFT)},
        "arm_L": {25: (5, 0, 0, NO_SHIFT), 0: (30, 0, 0, NO_SHIFT)},
        "arm_R": {25: (8, 0, 0, NO_SHIFT), 0: (24, 0, 0, NO_SHIFT)},
        "shield": {60: (-1, 0, 0, NO_SHIFT), 25: (-3, 0, 0, NO_SHIFT), 0: (-8, 0, 0, NO_SHIFT)},
    },
    "gone": {},
    "added": {},
    "fire": {"shield": (0.0, (0.0, 0.0, -0.04))},
    "walk_arms": {"arm_L": -4.0, "arm_R": 4.0},
    "walk_mantle": 0.0,
}

MODELS = {model["id"]: model for model in (INFANTRY, GUARD)}


def part_present(model, name, wear):
    if name in model["added"]:
        return wear in model["added"][name]
    return wear not in model["gone"].get(name, set())
