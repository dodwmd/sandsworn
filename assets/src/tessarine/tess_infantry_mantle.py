"""The Tessarine shoulder mantle as one closed piece: a domed yoke over the shoulders and a bowed skirt on eight-sided rings.

docs/art-bible/11-tessarine.md T3 and section 4. Each ring is (half width, half depth, height). The yoke (collar to shoulder)
and the skirt (shoulder to hem) both bulge outward by 8 to 10% of their span, so no facet is a flat plate. The TEAM cloth is
the yoke across the back and over both shoulders, running down the outer face of each shoulder: the yoke faces slope up by
more than 30 degrees, it is one island, and it is seen from every side. The hem is a salt-tape wall; the underside and the neck
cap are hidden faces. The wreck keeps a scorched stub of the yoke and a short skirt; its TEAM faces are dark grey and lie on
the back and the right shoulder, clear of the left arm that the wreck swings out.
"""

from scout_buggy_geo import BPart
from tess_infantry_cloth import loft, octagon
from tess_infantry_palette import CANVAS, HIDDEN, SALT, SCORCH

NECK_Z = 0.725
RINGS = {
    True: ((0.07, 0.072, 0.755), (0.13, 0.11, 0.753), (0.2, 0.15, 0.725), (0.219, 0.185, 0.645), (0.205, 0.19, 0.56), (0.205, 0.19, 0.515)),
    False: ((0.07, 0.072, 0.755), (0.11, 0.085, 0.753), (0.145, 0.105, 0.725), (0.15, 0.115, 0.70), (0.15, 0.12, 0.64), (0.15, 0.12, 0.61)),
}
HEM_LIFT = {True: (0.0, 0.07, 0.07, 0.0, 0.0, 0.085, 0.085, 0.0), False: (0.0, 0.03, 0.03, 0.0, 0.0, 0.03, 0.03, 0.0)}
ALL_BUT_FRONT = frozenset({0, 2, 3, 4, 5, 6, 7})
SIDES = frozenset({3, 7})
NO_FACES = frozenset()
STUB_YOKE = frozenset({4, 5, 6, 7, 0})
TEAM_FACES = {True: (NO_FACES, ALL_BUT_FRONT, SIDES, NO_FACES, NO_FACES), False: (NO_FACES, STUB_YOKE, NO_FACES, NO_FACES, NO_FACES)}


def ring_points(living, index):
    half_width, half_depth, height = RINGS[living][index]
    return octagon(half_width, half_depth, height, HEM_LIFT[living] if index >= 4 else None)


def mantle(hp, wear):
    part = BPart("mantle", hp, (0.0, 0.0, NECK_Z))
    living = wear > 0
    cloth, tape = (CANVAS, SALT) if living else (SCORCH, SCORCH)
    faces = TEAM_FACES[living]
    bands = [(cloth, team) for team in faces[:-1]] + [(tape, faces[-1])]
    loft(part, [ring_points(living, index) for index in range(len(RINGS[living]))], bands, caps=(HIDDEN, HIDDEN))
    return part
