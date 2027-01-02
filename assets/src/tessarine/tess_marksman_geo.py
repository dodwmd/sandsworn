"""Tessarine gale marksman geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns Part objects (bmesh, world space, +Y forward, tiles) and effect anchors. Wear 100/60/25/0 changes
the shape through the cumulative table in tess_marksman_data (lost parts, a torn sash end, a loose gaiter wrap, scorched stubs).
A slim figure on a dark frame: a wide bowed sun shade over an open face, a flared neck cloth (TEAM) that drops to a bib, a canvas
tunic with a sage sash, a cloak (TEAM) hung from the waist on the left flank and bowed across its width, and a long rifle on a forked rest (a
pole with a Y fork under the fore-end). Every part is a closed solid. The kits are the infantry ones: tess_infantry_cloth lofts and hung panels.
"""

from figure_data import part_present
from figure_part import box, pose_parts, prism, settle_on_ground, taper
from harvester_geo import V, lerp
from scout_buggy_geo import BPart
from tess_infantry_cloth import PanelSpec, hexagon, hung_panel, loft, octagon
from tess_infantry_geo import BOOT_PROFILE, BOOT_TOP, bow, centre_of, lay_rifle_flat
from tess_infantry_palette import CANVAS, CORD, HIDDEN, SAGE, SCORCH, SPAR, STEEL
from tess_marksman_data import MODEL, MUZZLE_Y, RIFLE_X, RIFLE_Z

HIP_Z, WAIST_Z, SHOULDER_Z, NECK_Z = 0.44, 0.47, 0.70, 0.725
WRECK_TORSO_TOP = 0.67
LEG_X, ARM_X = 0.06, 0.095
BOOT_HALF_WIDTH = 0.045
SHIN_RADII = (0.034, 0.038)
GAITER_SPAN, GAITER_HALF = (0.105, 0.26), (0.042, 0.046)
LOOSE_WRAP = (0.035, 0.06, 0.18)
BELT_HALF, BELT_TOP = (0.092, 0.075), 0.485
SASH_HALF, SASH_SPAN = (0.088, 0.078), (0.475, 0.535)
SASH_TAIL = {100: 0.31, 60: 0.38}
TORSO_RINGS = ((0.072, 0.056, 0.47), (0.082, 0.066, 0.58), (0.083, 0.064, 0.68), (0.058, 0.05, 0.705))
HEAD_BOX = ((-0.036, 0.036, -0.042, 0.046), 0.70, (-0.044, 0.044, -0.05, 0.054), 0.815)
SUN_SHADE = ((0.058, 0.064, 0.80), (0.147, 0.19, 0.772), (0.147, 0.19, 0.812), (0.066, 0.07, 0.845), (0.045, 0.05, 0.885))
SUN_SHADE_APEX = V(0.0, 0.0, 0.898)
NECK_RINGS = {
    True: ((0.062, 0.066, 0.73), (0.10, 0.088, 0.715), (0.155, 0.14, 0.69), (0.16, 0.14, 0.65), (0.16, 0.14, 0.58)),
    False: ((0.062, 0.066, 0.73), (0.10, 0.088, 0.715), (0.155, 0.14, 0.69), (0.16, 0.14, 0.65)),
}
NECK_HEM_LIFT = (0.0, -0.04, -0.04, 0.0, 0.0, -0.02, -0.02, 0.0)
NECK_STUB_TEAM = frozenset({4, 5, 6, 7, 0})
CLOAK_TOP, CLOAK_HEM, CLOAK_STUB_HEM = 0.525, 0.21, 0.40
CLOAK_INNER_X = (-0.128, -0.148)
CLOAK_HALF_Y = (0.085, 0.095)
CLOAK_THICKNESS, CLOAK_SAG_SHARE = 0.035, 0.095
CLOAK_BORDER = 0.12
CLOAK_COLUMNS = (0.0, CLOAK_BORDER, 0.5, 1.0 - CLOAK_BORDER, 1.0)
CLOAK_ROWS = (0.0, 0.18, 0.88, 1.0)
CLOAK_PIVOT = (-0.13, 0.0, CLOAK_TOP)
STOCK_PROFILE = [(-0.20, 0.43), (-0.12, 0.44), (0.03, 0.45), (0.03, 0.495), (-0.12, 0.505), (-0.20, 0.49)]
ACTION_PROFILE = [(0.0, 0.445), (0.17, 0.45), (0.17, 0.49), (0.0, 0.495)]
RIFLE_HALF_WIDTH, BARREL_RADIUS, TINE_RADIUS = 0.03, 0.03, 0.02
REST_TIPS, REST_JUNCTION, REST_FOOT = (0.032, 0.27, 0.45), (0.0, 0.30, 0.36), (0.0, 0.33, 0.22)
DROP_GAP, GROUND_GAP = 0.04, 0.002


def hips(hp):
    P = BPart("hips", hp, (0.0, 0.0, HIP_Z))
    loft(P, [hexagon(*BELT_HALF, z) for z in (HIP_Z, BELT_TOP)], [(CORD, False)], caps=(HIDDEN, CORD))
    return P


def leg(hp, side):
    cx = side * LEG_X
    P = BPart(f"leg_{'L' if side < 0 else 'R'}", hp, (cx, 0.0, HIP_Z))
    prism(P, BOOT_PROFILE, cx - BOOT_HALF_WIDTH, cx + BOOT_HALF_WIDTH, lambda index: CORD)
    P.cyl(V(cx, 0, BOOT_TOP - 0.01), V(cx, 0, HIP_Z + 0.015), *SHIN_RADII, segs=6, region=SPAR)
    return P


def beside(points, dx):
    return [V(p.x + dx, p.y, p.z) for p in points]


def gaiter(hp, side, wear):
    cx = side * LEG_X
    P = BPart(f"gaiter_{'L' if side < 0 else 'R'}", hp, (cx, 0.0, 0.19))
    loft(P, [beside(hexagon(*GAITER_HALF, z), cx) for z in GAITER_SPAN], [(CANVAS, False)], caps=(HIDDEN, CANVAS))
    if wear == 60 and side > 0:
        outer, inner, low = LOOSE_WRAP
        box(P, cx + outer, cx + inner, -0.02, 0.02, low, GAITER_SPAN[1] + 0.002, CANVAS, ch=0.0, flat_bottom=False, drop_bottom=False)
    return P


def torso(hp, wear):
    P = BPart("torso", hp, (0.0, 0.0, WAIST_Z))
    if wear == 0:
        taper(P, (-0.05, 0.05, -0.04, 0.04), WAIST_Z, (-0.085, 0.085, -0.06, 0.06), WRECK_TORSO_TOP, SPAR, ch=0.0, flat_bottom=False, drop_bottom=False)
    else:
        loft(P, [hexagon(hx, hy, z) for hx, hy, z in TORSO_RINGS], [(SAGE, False)] * 3)
    return P


def head(hp, wear):
    P = BPart("head", hp, (0.0, 0.0, NECK_Z))
    lower, z0, upper, z1 = HEAD_BOX
    taper(P, lower, z0, upper, z1, CORD if wear else SCORCH, ch=0.0, flat_bottom=False, drop_bottom=False)
    if wear:
        loft(P, [hexagon(*dims) for dims in SUN_SHADE], [(CORD, False), (CORD, False), (CANVAS, False), (CANVAS, False)], caps=(CORD, CANVAS), apex=SUN_SHADE_APEX)
    return P


def neck_cloth(hp, wear):
    """The TEAM neck cloth: a flared collar whose front drops to a bib. The wreck keeps a scorched stub on the back and right."""
    P = BPart("neck_cloth", hp, (0.0, 0.0, NECK_Z))
    living = wear > 0
    rings = [octagon(hx, hy, z, NECK_HEM_LIFT if living and index >= 3 else None) for index, (hx, hy, z) in enumerate(NECK_RINGS[living])]
    if living:
        loft(P, rings, [(CANVAS, True), (CANVAS, True), (CANVAS, True), (CORD, False)], caps=(SAGE, SAGE))
    else:
        loft(P, rings, [(SCORCH, NECK_STUB_TEAM)] * 3, caps=(SCORCH, SCORCH))
    return P


def sash(hp, wear):
    P = BPart("sash", hp, (0.0, 0.0, 0.50))
    loft(P, [hexagon(*SASH_HALF, z) for z in SASH_SPAN], [(SAGE, False)], caps=(HIDDEN, SAGE))
    tail_foot = SASH_TAIL[wear]
    taper_ratio = 1.0 if wear == 100 else 0.55

    def outer(u, v):
        return V(lerp(-0.065, -0.04, v) + (u - 0.5) * 0.05 * lerp(1.0, taper_ratio, v), 0.102 + 0.008 * bow(u), lerp(0.50, tail_foot, v))

    def inner(u, v):
        return V(outer(u, v).x, 0.064, outer(u, v).z)

    hung_panel(P, PanelSpec(outer, inner, (0.0, 1.0), (0.0, 1.0), (), SAGE, CORD, inner_region=SAGE))
    return P


def cloak_inner(u, v, hem):
    """The inner skin: the flank of the left arm at the top, flaring outward toward the hem. Its side columns are drawn toward the body by `CLOAK_SAG_SHARE` of the span, so the whole slab bows outward across its width."""
    half_y = lerp(*CLOAK_HALF_Y, v)
    sag = CLOAK_SAG_SHARE * 2 * half_y * (1.0 - bow(u))
    return V(lerp(*CLOAK_INNER_X, v) + sag, lerp(half_y, -half_y, u), lerp(CLOAK_TOP, hem, v))


def mantle(hp, wear):
    """The cloak: a bowed slab hung from its top edge on the left flank, its top border pressed into the sleeve and its TEAM panel clear of every leg."""
    P = BPart("mantle", hp, CLOAK_PIVOT)
    hem = CLOAK_HEM if wear else CLOAK_STUB_HEM

    def inner(u, v):
        return cloak_inner(u, v, hem)

    def outer(u, v):
        return inner(u, v) + V(-CLOAK_THICKNESS, 0.0, 0.0)

    cloth, tape, lining = (CANVAS, CORD, SAGE) if wear else (SCORCH, SCORCH, SCORCH)
    hung_panel(P, PanelSpec(outer, inner, CLOAK_COLUMNS, CLOAK_ROWS, (1, 2), cloth, tape, (1,), inner_region=lining))
    P.markers["smoke_cloak"] = V(-0.17, 0.0, 0.36)
    return P


def arm(hp, side, spec):
    tilt, wear = spec
    cx = side * ARM_X
    pivot = V(cx, 0.0, SHOULDER_Z)
    P = BPart(f"arm_{'L' if side < 0 else 'R'}", hp, pivot)
    P.cyl(V(cx, 0, 0.68), V(cx, 0, 0.45), 0.04, 0.033, segs=6, region=CANVAS if wear else CORD)
    box(P, cx - 0.032, cx + 0.032, -0.032, 0.032, 0.385, 0.465, CORD, ch=0.0, flat_bottom=False, drop_bottom=False)
    P.rotate("X", tilt, pivot)
    return P


def rifle(hp):
    P = BPart("rifle", hp, (RIFLE_X, 0.0, RIFLE_Z))
    prism(P, ACTION_PROFILE, RIFLE_X - RIFLE_HALF_WIDTH, RIFLE_X + RIFLE_HALF_WIDTH, lambda index: SPAR)
    P.cyl(V(RIFLE_X, 0.165, 0.47), V(RIFLE_X, MUZZLE_Y, 0.47), BARREL_RADIUS, segs=6, region=STEEL)
    P.markers["anchor_muzzle"] = V(RIFLE_X, MUZZLE_Y, 0.47)
    return P


def stock(hp):
    P = BPart("stock", hp, (RIFLE_X, -0.1, 0.47))
    prism(P, STOCK_PROFILE, RIFLE_X - RIFLE_HALF_WIDTH, RIFLE_X + RIFLE_HALF_WIDTH, lambda index: CORD)
    return P


def forked_rest(hp):
    """A pole under the fore-end that forks into two tines at its top, one each side of the barrel."""
    P = BPart("rest", hp, (RIFLE_X, 0.27, 0.44))
    junction, foot = (V(RIFLE_X + REST_JUNCTION[0], *REST_JUNCTION[1:]), V(RIFLE_X + REST_FOOT[0], *REST_FOOT[1:]))
    P.cyl(junction, foot, TINE_RADIUS, TINE_RADIUS, segs=3, region=SPAR)
    for side in (-1, 1):
        tip = V(RIFLE_X + side * REST_TIPS[0], *REST_TIPS[1:])
        P.cyl(tip, junction, TINE_RADIUS, TINE_RADIUS, segs=3, region=SPAR)
    return P


def roster(hp, wear):
    makers = {
        "hips": hips, "leg_L": lambda h: leg(h, -1), "leg_R": lambda h: leg(h, 1), "gaiter_L": lambda h: gaiter(h, -1, wear), "gaiter_R": lambda h: gaiter(h, 1, wear),
        "torso": lambda h: torso(h, wear), "head": lambda h: head(h, wear), "neck_cloth": lambda h: neck_cloth(h, wear), "sash": lambda h: sash(h, wear),
        "mantle": lambda h: mantle(h, wear), "arm_L": lambda h: arm(h, -1, (4.0, wear)), "arm_R": lambda h: arm(h, 1, (10.0, wear)),
        "rifle": rifle, "stock": stock, "rest": forked_rest,
    }
    return [make(hp) for name, make in makers.items() if part_present(MODEL, name, wear)]


def drop_broken_rifle(parts):
    """The wreck's rifle lies flat on the ground beside the hand that held it, and the stock that snapped off lies across behind its butt."""
    by_name = {part.name: part for part in parts}
    rifle_part, stock_part, hand = by_name["rifle"], by_name["stock"], by_name["arm_R"]
    for piece in (rifle_part, stock_part):
        lay_rifle_flat(piece)
    outside = max(v.co.x for v in hand.bm.verts) + DROP_GAP - min(v.co.x for v in rifle_part.bm.verts)
    rifle_part.shift(V(outside, 0.0, GROUND_GAP - min(v.co.z for v in rifle_part.bm.verts)))
    stock_part.rotate("Z", 90.0, centre_of(stock_part))
    behind = min(v.co.y for v in rifle_part.bm.verts) - DROP_GAP - max(v.co.y for v in stock_part.bm.verts)
    aligned = max(v.co.x for v in rifle_part.bm.verts) - max(v.co.x for v in stock_part.bm.verts)
    stock_part.shift(V(aligned, behind, GROUND_GAP - min(v.co.z for v in stock_part.bm.verts)))


def build(hp, wear):
    parts = roster(hp, wear)
    pose_parts(parts, MODEL, wear)
    if wear == 0:
        settle_on_ground(parts)
        drop_broken_rifle(parts)
    for index, part in enumerate(parts):
        part.finish(index)
    anchors = {}
    for part in parts:
        anchors.update(part.markers)
    if wear > 25:
        anchors = {name: pos for name, pos in anchors.items() if not name.startswith("smoke_")}
    return parts, anchors
