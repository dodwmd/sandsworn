"""Vertex wear (G) targets per ridge skiff state as data (no Blender imports).

Chapter 11 section 5: the two light vehicles trend up one scarring level, so the non-TEAM mean is 0.45 / 0.65 / 0.82 / 0.94 for
wear 100 / 60 / 25 / wreck, and the TEAM zone sits at least 0.10 lower in every state. The paint step centres the noise on
`TARGET_MEAN`, so the means come from this table; ridge_skiff_check asserts `TOLERANCE` and `TEAM_DROP_MIN` on the exported GLBs.
"""

TARGET_MEAN = {100: 0.45, 60: 0.65, 25: 0.82, 0: 0.94}
TOLERANCE = 0.03
TEAM_DROP = 0.12
TEAM_DROP_MIN = 0.10
NOISE_SPAN = 0.16
HEIGHT_SLOPE = 0.06
