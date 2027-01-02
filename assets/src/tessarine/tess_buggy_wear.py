"""Vertex wear (G) targets per scout buggy state as data (no Blender imports).

Chapter 11 section 5: the scout buggy is a light vehicle, scarring Level 2 up, so the non-TEAM mean is 0.45 / 0.65 / 0.82 / 0.94 for
wear 100 / 60 / 25 / wreck and the TEAM zone sits at least 0.10 lower in every state (0.12 by construction). The paint step centres
the noise on `TARGET_MEAN`; tess_buggy_check asserts `BANDS` and `TEAM_DROP_MIN` on the exported GLBs.
"""

TARGET_MEAN = {100: 0.45, 60: 0.65, 25: 0.82, 0: 0.94}
BAND = 0.03
BANDS = {wear: (mean - BAND, mean + BAND) for wear, mean in TARGET_MEAN.items()}
TEAM_DROP = 0.12
TEAM_DROP_MIN = 0.10
