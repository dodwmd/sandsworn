"""Tessarine infantry geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns Part objects (bmesh, world space, +Y forward, tiles) and effect anchors. Wear 100/60/25/0 changes
the shape through the cumulative table in tess_infantry_data (lost parts, torn hems, scorched stubs). The figure is a light
dark frame (legs, pack spine, torso frame, rifle) under stretched cloth: a knee-length coat with a scalloped hem, a headcloth
tied at the nape, a shoulder mantle, a chest flap and a pack cover (the TEAM cloth), a bedroll and a water-skin.
"""

from mathutils import Vector

from figure_data import part_present
from figure_part import box, pose_parts, prism, settle_on_ground, taper
from harvester_geo import V, lerp
from scout_buggy_geo import BPart
from tess_infantry_cloth import PanelSpec, hung_panel, loft, octagon
from tess_infantry_data import MODEL
from tess_infantry_palette import CANVAS, CORD, HIDDEN, SAGE, SALT, SCORCH, SPAR, STEEL

HIP_Z, WAIST_Z, SHOULDER_Z, NECK_Z = 0.44, 0.47, 0.70, 0.725
LEG_X, ARM_X = 0.085, 0.125
BOOT_TOP = 0.10
RIFLE_X, RIFLE_Z = 0.17, 0.46
MUZZLE_Y = 0.24
ARM_R_CARRY_DEG, ARM_L_HANG_DEG = 35.0, 6.0
COAT_PROFILE = ((0.70, 0.105, 0.08), (0.58, 0.12, 0.09), (0.45, 0.135, 0.10), (0.345, 0.175, 0.117), (0.32, 0.19, 0.125))
HEM_BASE = {100: 0.32, 60: 0.32, 25: 0.39, 0: 0.32}
HEM_LIFT = {100: (0.0, -0.014) * 4, 60: (0.0, 0.07, 0.0, -0.014, 0.0, 0.07, 0.0, -0.014), 25: (0.0, -0.02) * 4, 0: (0.0,) * 8}
TAPE_HEIGHT = 0.025
BEDROLL_Y, BEDROLL_Z = -0.20, 0.36
MANTLE_OUTER, MANTLE_STUB = (0.20, 0.14), (0.13, 0.10)
MANTLE_RIM_Z = (0.62, 0.66)
MANTLE_HOLE = 0.052
MANTLE_BAND, MANTLE_BAND_TOP = 0.027, 0.69
CLOTH_THICKNESS = 0.04
FLAP_BORDER, COVER_BORDER = 0.10, 0.195


def coat_half(z):
    """Half width and depth of the coat at height z (piecewise linear between the profile rings)."""
    rings = sorted(COAT_PROFILE)
    z = min(max(z, rings[0][0]), rings[-1][0])
    for (z0, x0, y0), (z1, x1, y1) in zip(rings, rings[1:]):
        if z0 <= z <= z1:
            t = (z - z0) / (z1 - z0)
            return lerp(x0, x1, t), lerp(y0, y1, t)
    raise ValueError(z)


def band(P, z0, z1, margin, region):
    """A solid ring of cloth or hide around the coat between two heights, proud of it by `margin`."""
    rings = [octagon(*(h + margin for h in coat_half(z)), z) for z in (z0, z1)]
    loft(P, rings, [(region, False)])


def hips(hp):
    P = BPart("hips", hp, (0.0, 0.0, HIP_Z))
    band(P, HIP_Z, 0.485, 0.012, CORD)
    return P


def torso(hp):
    P = BPart("torso", hp, (0.0, 0.0, WAIST_Z))
    taper(P, (-0.085, 0.085, -0.06, 0.06), WAIST_Z, (-0.10, 0.10, -0.07, 0.07), SHOULDER_Z, SPAR, ch=0.0)
    return P


def coat(hp, wear):
    P = BPart("coat", hp, (0.0, 0.0, WAIST_Z))
    lift, base = HEM_LIFT[wear], HEM_BASE[wear]
    tape_base = base + TAPE_HEIGHT
    rings = [octagon(*coat_half(z)[:2], z) for z in (0.70, 0.58, 0.45)]
    rings.append(octagon(*coat_half(tape_base), tape_base, lift))
    rings.append(octagon(*coat_half(base), base, lift))
    loft(P, rings, [(CANVAS, False)] * 3 + [(SALT, False)])
    return P


def sash(hp):
    P = BPart("sash", hp, (0.0, 0.0, 0.52))
    band(P, 0.49, 0.55, 0.012, SAGE)
    return P


def leg(hp, side):
    cx = side * LEG_X
    P = BPart(f"leg_{'L' if side < 0 else 'R'}", hp, (cx, 0.0, HIP_Z))
    P.cyl(V(cx, 0, BOOT_TOP), V(cx, 0, HIP_Z), 0.05, 0.06, segs=6, region=SPAR, caps=False)
    P.cyl(V(cx, 0, 0.20), V(cx, 0, 0.235), 0.066, segs=6, region=CORD)
    taper(P, (cx - 0.056, cx + 0.056, -0.06, 0.10), 0.0, (cx - 0.05, cx + 0.05, -0.05, 0.06), BOOT_TOP, CORD, drop=("T",), ch=0.0, flat_bottom=False)
    return P


def head(hp):
    P = BPart("head", hp, (0.0, 0.0, NECK_Z))
    P.cyl(V(0, 0, 0.70), V(0, 0, 0.79), 0.035, segs=5, region=CORD, caps=False)
    box(P, -0.05, 0.05, -0.045, 0.06, 0.785, 0.855, CORD, ch=0.0, flat_bottom=False)
    taper(P, (-0.072, 0.072, -0.078, 0.072), 0.845, (-0.058, 0.058, -0.062, 0.058), 0.895, CANVAS, ch=0.0, flat_bottom=False)
    box(P, -0.062, 0.062, -0.082, -0.03, 0.79, 0.845, CANVAS, drop=("T",), ch=0.0, flat_bottom=False)
    box(P, -0.05, 0.05, -0.115, -0.08, 0.775, 0.83, CANVAS, drop=("F",), ch=0.0, flat_bottom=False)
    return P


def mantle(hp, wear):
    """A shoulder cape hung from the neck: a TEAM skirt band on a canvas yoke, hem tape on the rim, a collar hole."""
    P = BPart("mantle", hp, (0.0, 0.0, NECK_Z))
    hx, hy = MANTLE_STUB if wear == 0 else MANTLE_OUTER
    rim_low, rim_high = MANTLE_RIM_Z
    rings = [
        octagon(hx, hy, rim_low), octagon(hx, hy, rim_high), octagon(hx - MANTLE_BAND, hy - MANTLE_BAND, MANTLE_BAND_TOP),
        octagon(MANTLE_HOLE, MANTLE_HOLE, 0.775), octagon(MANTLE_HOLE, MANTLE_HOLE, 0.735),
    ]
    plain = SCORCH if wear == 0 else CANVAS
    loft(P, rings, [(SCORCH if wear == 0 else SALT, False), (CANVAS, True), (plain, False), (HIDDEN, False), (HIDDEN, False)], closed=True)
    return P


def panel(P, surface, inward, border):
    """A panel one column wide in its hem border on each side and one row tall: the centre column is TEAM."""
    hung_panel(P, PanelSpec(surface, inward, CLOTH_THICKNESS, (0.0, border, 1.0 - border, 1.0), (0.0, 1.0), (1,)))


def chest_flap(hp, wear):
    P = BPart("chest_flap", hp, (0.0, 0.115, 0.60))
    width, top, height, bow = (0.10, 0.58, 0.10, 0.012) if wear == 0 else (0.17, 0.60, 0.26, 0.016)

    def surface(u, v):
        z = top - v * height
        return V((u - 0.5) * width, coat_half(z)[1] + 0.012 + CLOTH_THICKNESS + bow * (1 - (2 * u - 1) ** 2), z)

    panel(P, surface, Vector((0, -1, 0)), FLAP_BORDER)
    return P


def backpack(hp, wear):
    P = BPart("backpack", hp, (0.0, -0.125, 0.62))
    box(P, -0.06, 0.06, -0.155, -0.097, 0.32, 0.69, SPAR, drop=("F",), ch=0.0, flat_bottom=False)
    width, top, height, bow = (0.10, 0.60, 0.10, 0.012) if wear == 0 else (0.20, 0.69, 0.26, 0.024)

    def surface(u, v):
        return V((u - 0.5) * width, -(0.165 + CLOTH_THICKNESS + bow * (1 - (2 * u - 1) ** 2)), top - v * height)

    panel(P, surface, Vector((0, 1, 0)), COVER_BORDER)
    P.markers["smoke_pack"] = V(0.0, -0.20, 0.58)
    return P


def bedroll(hp, wear):
    P = BPart("bedroll", hp, (0.0, BEDROLL_Y, BEDROLL_Z))
    P.cyl(V(-0.14, BEDROLL_Y, BEDROLL_Z), V(0.14, BEDROLL_Y, BEDROLL_Z), 0.062, segs=8, region=SAGE)
    straps = (0.08,) if wear == 60 else (-0.08, 0.08)
    for x in straps:
        P.cyl(V(x - 0.0175, BEDROLL_Y, BEDROLL_Z), V(x + 0.0175, BEDROLL_Y, BEDROLL_Z), 0.068, segs=6, region=CORD, caps=False)
    return P


def water_skin(hp):
    P = BPart("water_skin", hp, (-0.05, BEDROLL_Y, 0.30))
    P.cyl(V(-0.05, BEDROLL_Y, 0.19), V(-0.05, BEDROLL_Y, 0.31), 0.06, segs=6, region=CORD)
    return P


def arm(hp, side, tilt):
    cx = side * ARM_X
    pivot = V(cx, 0.0, SHOULDER_Z)
    P = BPart(f"arm_{'L' if side < 0 else 'R'}", hp, pivot)
    P.cyl(V(cx, 0, 0.68), V(cx, 0, 0.45), 0.048, 0.04, segs=6, region=CANVAS)
    box(P, cx - 0.04, cx + 0.04, -0.04, 0.04, 0.385, 0.45, CORD, ch=0.0, flat_bottom=False)
    P.rotate("X", tilt, pivot)
    return P


RIFLE_PROFILE = [(-0.13, 0.43), (-0.03, 0.435), (0.08, 0.44), (0.20, 0.44), (0.20, 0.49), (0.08, 0.50), (-0.03, 0.50), (-0.13, 0.49)]
RIFLE_REGIONS = [CORD, CORD, SPAR, SPAR, SPAR, SPAR, CORD, CORD]


def rifle(hp):
    P = BPart("rifle", hp, (RIFLE_X, 0.0, RIFLE_Z))
    prism(P, RIFLE_PROFILE, RIFLE_X - 0.03, RIFLE_X + 0.03, lambda i: RIFLE_REGIONS[i])
    P.cyl(V(RIFLE_X, 0.2, RIFLE_Z), V(RIFLE_X, MUZZLE_Y, RIFLE_Z), 0.03, segs=6, region=STEEL)
    P.drop_plane((RIFLE_X, 0.2, RIFLE_Z), (0, -1, 0))
    P.markers["anchor_muzzle"] = V(RIFLE_X, MUZZLE_Y, RIFLE_Z)
    return P


def roster(hp, wear):
    makers = {
        "hips": hips, "leg_L": lambda h: leg(h, -1), "leg_R": lambda h: leg(h, 1), "torso": torso, "coat": lambda h: coat(h, wear),
        "head": head, "mantle": lambda h: mantle(h, wear), "chest_flap": lambda h: chest_flap(h, wear), "sash": sash,
        "backpack": lambda h: backpack(h, wear), "bedroll": lambda h: bedroll(h, wear), "water_skin": water_skin,
        "arm_L": lambda h: arm(h, -1, ARM_L_HANG_DEG), "arm_R": lambda h: arm(h, 1, ARM_R_CARRY_DEG), "rifle": rifle,
    }
    return [make(hp) for name, make in makers.items() if part_present(MODEL, name, wear)]


def build(hp, wear):
    parts = roster(hp, wear)
    pose_parts(parts, MODEL, wear)
    if wear == 0:
        settle_on_ground(parts)
    for index, part in enumerate(parts):
        part.finish(index)
    anchors = {}
    for part in parts:
        anchors.update(part.markers)
    if wear > 25:
        anchors = {name: pos for name, pos in anchors.items() if not name.startswith("smoke_")}
    return parts, anchors
