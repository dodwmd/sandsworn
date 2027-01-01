"""Tessarine infantry geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns Part objects (bmesh, world space, +Y forward, tiles) and effect anchors. Wear 100/60/25/0 changes
the shape through the cumulative table in tess_infantry_data (lost parts, torn hems, scorched stubs). The figure is a light
dark frame (legs, pack frame, torso frame, rifle) under stretched cloth: a knee-length coat with a scalloped hem, a headcloth
tied at the nape, a 0.30 shoulder mantle, a chest flap and a pack cover (the TEAM cloth), a bedroll and a water-skin. Every part
is a closed solid, and every cloth panel is seated on the body it hangs from.
"""

from figure_data import part_present
from figure_part import box, pose_parts, prism, settle_on_ground, taper
from harvester_geo import V, lerp
from scout_buggy_geo import BPart
from tess_infantry_cloth import PanelSpec, chamfered, hexagon, hung_panel, loft, octagon
from tess_infantry_data import MODEL
from tess_infantry_palette import CANVAS, CORD, HIDDEN, SAGE, SALT, SCORCH, SPAR, STEEL

HIP_Z, WAIST_Z, SHOULDER_Z, NECK_Z = 0.44, 0.47, 0.70, 0.725
LEG_X, ARM_X = 0.085, 0.11
BOOT_TOP, BOOT_HALF_WIDTH = 0.105, 0.05
BOOT_PROFILE = [(-0.055, 0.0), (0.105, 0.0), (0.085, 0.05), (0.05, BOOT_TOP), (-0.05, BOOT_TOP), (-0.06, 0.04)]
RIFLE_X, RIFLE_Z = 0.155, 0.46
MUZZLE_Y = 0.24
RIFLE_PROFILE = [(-0.13, 0.43), (0.08, 0.44), (0.20, 0.44), (0.20, 0.49), (0.08, 0.50), (-0.13, 0.49)]
RIFLE_REGIONS = [CORD, SPAR, SPAR, SPAR, CORD, CORD]
RIFLE_DROP_X, RIFLE_GROUND_GAP = 0.03, 0.002
ARM_R_CARRY_DEG, ARM_L_HANG_DEG = 10.0, 4.0
COAT_PROFILE = ((0.70, 0.105, 0.08), (0.58, 0.12, 0.09), (0.45, 0.135, 0.10), (0.345, 0.175, 0.117), (0.32, 0.19, 0.125))
HEM_BASE = {100: 0.32, 60: 0.32, 25: 0.39, 0: 0.32}
HEM_LIFT = {100: (0.0, -0.014) * 4, 60: (0.0, 0.07, 0.0, -0.014, 0.0, 0.07, 0.0, -0.014), 25: (0.0, -0.02) * 4, 0: (0.0,) * 8}
TAPE_HEIGHT = 0.025
HEAD_RINGS = ((0.059, 0.076, 0.795), (0.061, 0.080, 0.840), (0.040, 0.052, 0.878))
HEAD_APEX = V(0.0, 0.0, 0.892)
HEAD_TOP, HEAD_WRECK_TOP = 0.845, 0.8726
MANTLE_COLLAR = (0.055, 0.055, 0.775)
MANTLE_SHOULDER, MANTLE_HEM = (0.17, 0.125, 0.04, 0.745), (0.205, 0.19, 0.055, 0.56)
MANTLE_STUB_SHOULDER, MANTLE_STUB_HEM = (0.13, 0.10, 0.03, 0.745), (0.15, 0.12, 0.04, 0.61)
MANTLE_HEM_LIFT = (0.0, 0.07, 0.07, 0.0, 0.0, 0.07, 0.07, 0.0)
MANTLE_STUB_LIFT = (0.0, 0.03, 0.03, 0.0, 0.0, 0.03, 0.03, 0.0)
MANTLE_WALL = 0.045
MANTLE_TEAM_FACES = frozenset({2, 3, 4})
MANTLE_STUB_TEAM_FACES = frozenset({5})
CLOTH_THICKNESS, CLOTH_SEAT = 0.04, 0.004
FLAP_BORDER, COVER_BORDER = 0.10, 0.10
FLAP_SPAN = {**dict.fromkeys((100, 60, 25), (0.085, 0.50, 0.29)), 0: (0.06, 0.62, 0.515)}
PACK_FRAME = (0.12, 0.16, 0.09, 0.28, 0.52)
COVER_SPAN = {**dict.fromkeys((100, 60, 25), (0.11, 0.50, 0.315)), 0: (0.06, 0.46, 0.34)}
COVER_BOW = 0.024
BEDROLL = (-0.19, 0.235)
SKIN = (-0.135, -0.17)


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


def torso(hp, wear):
    P = BPart("torso", hp, (0.0, 0.0, WAIST_Z))
    taper(P, (-0.085, 0.085, -0.06, 0.06), WAIST_Z, (-0.10, 0.10, -0.07, 0.07), SHOULDER_Z, SPAR if wear == 0 else HIDDEN, ch=0.0, flat_bottom=False, drop_bottom=False)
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
    prism(P, BOOT_PROFILE, cx - BOOT_HALF_WIDTH, cx + BOOT_HALF_WIDTH, lambda index: CORD)
    P.cyl(V(cx, 0, BOOT_TOP - 0.01), V(cx, 0, HIP_Z + 0.015), 0.05, 0.06, segs=6, region=SPAR)
    return P


def head(hp, wear):
    P = BPart("head", hp, (0.0, 0.0, NECK_Z))
    taper(P, (-0.035, 0.035, -0.035, 0.04), 0.70, (-0.05, 0.05, -0.045, 0.06), HEAD_WRECK_TOP if wear == 0 else HEAD_TOP, CORD, ch=0.0, flat_bottom=False, drop_bottom=False)
    if wear:
        headcloth(P)
    return P


def headcloth(P):
    """A domed crown (sag 13% of its span) on a hex ring, and a tied tail hanging over the nape."""
    loft(P, [hexagon(*dims) for dims in HEAD_RINGS], [(CANVAS, False)] * 2, caps=(HIDDEN, CANVAS), apex=HEAD_APEX)
    taper(P, (-0.018, 0.018, -0.098, -0.082), 0.748, (-0.034, 0.034, -0.108, -0.07), 0.84, CANVAS, ch=0.0, flat_bottom=False, drop_bottom=False)


def mantle(hp, wear):
    """A shoulder cape hung from the neck: a canvas yoke over the shoulders, a TEAM skirt, a hem tape wall and a flat underside."""
    P = BPart("mantle", hp, (0.0, 0.0, NECK_Z))
    stub = wear == 0
    shoulder, hem, lift = (MANTLE_STUB_SHOULDER, MANTLE_STUB_HEM, MANTLE_STUB_LIFT) if stub else (MANTLE_SHOULDER, MANTLE_HEM, MANTLE_HEM_LIFT)
    hem_drop = (*hem[:3], hem[3] - MANTLE_WALL)
    rings = [octagon(*MANTLE_COLLAR), chamfered(*shoulder), chamfered(*hem, lift), chamfered(*hem_drop, lift)]
    plain = SCORCH if stub else CANVAS
    loft(P, rings, [(plain, False), (CANVAS, MANTLE_STUB_TEAM_FACES if stub else MANTLE_TEAM_FACES), (SCORCH if stub else SALT, False)], caps=(plain, HIDDEN))
    return P


def panel(P, outer, inner, spec):
    """A panel one column wide in its hem border on each side and one row tall: the centre column is TEAM."""
    border, stub = spec
    cloth, tape = (SCORCH, SCORCH) if stub else (CANVAS, SALT)
    hung_panel(P, PanelSpec(outer, inner, (0.0, border, 1.0 - border, 1.0), (0.0, 1.0), (1,), cloth, tape))


def bow(u):
    return 1 - (2 * u - 1) ** 2


def chest_flap(hp, wear):
    P = BPart("chest_flap", hp, (0.0, 0.115, 0.50))
    half, top, bottom = FLAP_SPAN[wear]
    body_y = (lambda z: 0.06 - CLOTH_SEAT) if wear == 0 else (lambda z: coat_half(z)[1] - CLOTH_SEAT)
    bulge = 0.012 if wear == 0 else 0.016

    def height(v):
        return top - v * (top - bottom)

    def outer(u, v):
        return V((2 * u - 1) * half, body_y(height(v)) + CLOTH_SEAT + CLOTH_THICKNESS + bulge * bow(u), height(v))

    def inner(u, v):
        return V((2 * u - 1) * half, body_y(height(v)), height(v))

    panel(P, outer, inner, (FLAP_BORDER, wear == 0))
    return P


def backpack(hp, wear):
    P = BPart("backpack", hp, (0.0, -0.125, 0.50))
    half, back, front, low, high = PACK_FRAME
    box(P, -half, half, -back, -front, low, high, SPAR, ch=0.0, flat_bottom=False, drop_bottom=False, roles={"F": HIDDEN})
    cover_half, top, bottom = COVER_SPAN[wear]

    def height(v):
        return top - v * (top - bottom)

    def outer(u, v):
        return V((2 * u - 1) * cover_half, -(back + CLOTH_THICKNESS + COVER_BOW * bow(u)), height(v))

    def inner(u, v):
        return V((2 * u - 1) * cover_half, -(back - CLOTH_SEAT), height(v))

    panel(P, outer, inner, (COVER_BORDER, wear == 0))
    P.markers["smoke_pack"] = V(0.0, -0.20, 0.46)
    return P


def bedroll(hp, wear):
    P = BPart("bedroll", hp, (0.0, BEDROLL[0], BEDROLL[1]))
    y, z = BEDROLL
    P.cyl(V(-0.13, y, z), V(0.13, y, z), 0.062, segs=6, region=SAGE)
    if wear >= 60:
        P.cyl(V(0.08 - 0.0175, y, z), V(0.08 + 0.0175, y, z), 0.068, segs=6, region=CORD)
    return P


def water_skin(hp):
    x, y = SKIN
    P = BPart("water_skin", hp, (x, y, 0.23))
    P.cyl(V(x, y, 0.165), V(x, y, 0.295), 0.045, segs=6, region=CORD)
    return P


def arm(hp, side, spec):
    tilt, wear = spec
    cx = side * ARM_X
    pivot = V(cx, 0.0, SHOULDER_Z)
    P = BPart(f"arm_{'L' if side < 0 else 'R'}", hp, pivot)
    P.cyl(V(cx, 0, 0.68), V(cx, 0, 0.45), 0.044, 0.036, segs=6, region=CANVAS if wear else CORD)
    box(P, cx - 0.036, cx + 0.036, -0.036, 0.036, 0.385, 0.465, CORD, ch=0.0, flat_bottom=False, drop_bottom=False)
    P.rotate("X", tilt, pivot)
    return P


def rifle(hp):
    P = BPart("rifle", hp, (RIFLE_X, 0.0, RIFLE_Z))
    prism(P, RIFLE_PROFILE, RIFLE_X - 0.03, RIFLE_X + 0.03, lambda i: RIFLE_REGIONS[i])
    P.cyl(V(RIFLE_X, 0.19, RIFLE_Z), V(RIFLE_X, MUZZLE_Y, RIFLE_Z), 0.03, segs=6, region=STEEL)
    P.markers["anchor_muzzle"] = V(RIFLE_X, MUZZLE_Y, RIFLE_Z)
    return P


def roster(hp, wear):
    makers = {
        "hips": hips, "leg_L": lambda h: leg(h, -1), "leg_R": lambda h: leg(h, 1), "torso": lambda h: torso(h, wear), "coat": lambda h: coat(h, wear),
        "head": lambda h: head(h, wear), "mantle": lambda h: mantle(h, wear), "chest_flap": lambda h: chest_flap(h, wear), "sash": sash,
        "backpack": lambda h: backpack(h, wear), "bedroll": lambda h: bedroll(h, wear), "water_skin": water_skin,
        "arm_L": lambda h: arm(h, -1, (ARM_L_HANG_DEG, wear)), "arm_R": lambda h: arm(h, 1, (ARM_R_CARRY_DEG, wear)), "rifle": rifle,
    }
    return [make(hp) for name, make in makers.items() if part_present(MODEL, name, wear)]


def drop_rifle(parts):
    """The wreck's rifle lies on the ground beside the hand."""
    rifle_part = next(part for part in parts if part.name == "rifle")
    rifle_part.shift(V(RIFLE_DROP_X, 0.0, RIFLE_GROUND_GAP - min(v.co.z for v in rifle_part.bm.verts)))


def build(hp, wear):
    parts = roster(hp, wear)
    pose_parts(parts, MODEL, wear)
    if wear == 0:
        settle_on_ground(parts)
        drop_rifle(parts)
    for index, part in enumerate(parts):
        part.finish(index)
    anchors = {}
    for part in parts:
        anchors.update(part.markers)
    if wear > 25:
        anchors = {name: pos for name, pos in anchors.items() if not name.startswith("smoke_")}
    return parts, anchors
