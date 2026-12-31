"""Vertex wear (G) targets per lifter state as data (no Blender imports).

Chapter 01 2.4: Level 1 is 0.1 to 0.3, Level 2 is 0.35 to 0.6, Level 3 is 0.65 to 0.9, and the TEAM zone is at least
0.1 lower than the rest. The paint step centres the noise on `TARGET_MEAN`, so the means come from this table and not
from tuned constants; lifter_check asserts `BANDS` and `TEAM_DROP_MIN` on the exported GLBs.
"""

TARGET_MEAN = {100: 0.20, 60: 0.40, 25: 0.55, 0: 0.78}
BANDS = {100: (0.10, 0.30), 60: (0.35, 0.50), 25: (0.50, 0.60), 0: (0.65, 0.90)}
TEAM_DROP = 0.12
TEAM_DROP_MIN = 0.10
NOISE_SPAN = 0.16
HEIGHT_SLOPE = 0.06
