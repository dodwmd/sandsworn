"""Vertex wear (G) targets per state as data (no Blender imports).

Chapter 11 section 5: the harvester is a heavy vehicle, scarring Level 2, so the non-TEAM mean is 0.38 / 0.60 / 0.80 / 0.93
for wear 100 / 60 / 25 / wreck, and the TEAM zone sits at least 0.10 lower (chapter 00 2.4). The paint step centres the noise
on these means; tess_harvester_check asserts `BANDS` and `TEAM_DROP_MIN` on the exported GLBs.
"""

TARGET_MEAN = {100: 0.38, 60: 0.60, 25: 0.80, 0: 0.93}
BAND = 0.03
BANDS = {wear: (mean - BAND, mean + BAND) for wear, mean in TARGET_MEAN.items()}
TEAM_DROP = 0.12
TEAM_DROP_MIN = 0.10
