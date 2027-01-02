"""Meridian emplacement geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns StructPart objects (bmesh in world space, +Y forward, tiles, z 0 at the slab underside) and the effect
anchors. A solid casemate with battered walls on a two-step plinth, a flat roof slab whose four sides are the TEAM band, a turret collar,
the turret (a gun house with a gun port, TEAM on its top) carrying the barrel, a roof hatch, a vent and a ladder on the
east wall. The turret is one node turning about the collar axis, the barrel one node tilting about the trunnion and recoiling along its
own axis; both keep rest geometry around their pivot and carry their damage as node transform. Wear 100/60/25/0 (0 = wreck) comes from
emplacement_states. Face dropping has one rule, structure_pose.resting. Face layers: region, team, part (harvester_geo).
"""

import bmesh

import emplacement_states as layout
import structure_kit as kit
import structure_pose as pose
from harvester_geo import GLASS, IRON, SLAB, TEAM, V, box_pts, rect_pts
from structure_kit import StructPart

FOOTPRINT = (-layout.HALF, layout.HALF, -layout.HALF, layout.HALF)
PARENT, ANCHOR_HOSTS, NODE_PARTS = layout.PARENT, layout.ANCHOR_HOSTS, layout.NODE_PARTS
node_transforms = pose.node_transforms
BARREL_RINGS = (
    (layout.BARREL_REAR, 0.17, layout.BARREL_RADII[0], layout.BARREL_RADII[0], (False, True)),
    (0.17, 0.18, layout.BARREL_RADII[0], layout.BARREL_RADII[1], (True, True)),
    (0.18, 0.38, layout.BARREL_RADII[1], layout.BARREL_RADII[1], (True, True)),
    (0.38, 0.40, layout.BARREL_RADII[1], layout.BARREL_RADII[2], (True, True)),
    (0.40, layout.BARREL_MUZZLE, layout.BARREL_RADII[2], layout.BARREL_RADII[2], (True, False)),
)
RUBBLE = (
    ("rubble_cap", (0.0, -0.13), (0.32, 0.14, 0.07), 15.0, "cap"),
    ("rubble_shield", (0.0, 0.135), (0.31, 0.12, 0.10), -20.0, "shield"),
)
BRACKET_Z, BRACKET_THICK, BRACKET_WIDTH = (0.34, 0.54), 0.03, 0.02
RUNG_Z, RUNG_THICK, RAIL_WIDTH = (0.28, 0.40, 0.52, 0.64, 0.76), 0.025, 0.03
LADDER_FOOT = 0.18
HATCH_HALF, VENT_HALF = (0.04, 0.04), (0.06, 0.045)
CORBEL_DEPTH_TO, CORBEL_BOTTOM, CORBEL_WIDTH = 0.33, 0.59, 0.07
CORBEL_SITES = {0: (-0.05, 0.075, 0.20), 1: (-0.14, 0.0, 0.14), 2: (-0.14, 0.0, 0.14), 3: (-0.14, 0.0, 0.14)}
SIGHT_X, SIGHT_Y = (-0.17, -0.03), (-0.09, 0.01)
CHEEK = (0.13, 0.22, 0.08, 0.05)


def axis_of(name):
    return layout.AXES[name]


def is_designed_finding(wear, parts, finding):
    return False


def wall_half(z):
    """Half width of the casemate at height z: the battered plane from the base to the top."""
    share = (z - layout.FLOOR) / (layout.CASEMATE_TOP - layout.FLOOR)
    return layout.CASEMATE_BASE + (layout.CASEMATE_TOP_HALF - layout.CASEMATE_BASE) * share


def square(half):
    return (-half, half, -half, half)


def footing(hp, wear):
    return kit.footing_course(hp, FOOTPRINT, kit.outset_rect(layout.HALL, layout.PLINTH_OUTSETS[0]), abuts_plinth=True)


def plinth(hp, wear):
    return kit.plinth_steps(hp, layout.HALL, None, 0.0, outsets=layout.PLINTH_OUTSETS)


def casemate(hp, wear):
    top = layout.casemate_top(wear)
    part = StructPart("casemate", hp, pivot=(0.0, 0.0, layout.FLOOR))
    drop = ("B",) + pose.resting(layout.STATE[wear], "casemate", ("T",), "roof")
    part.box(rect_pts(square(layout.CASEMATE_BASE), layout.FLOOR, square(wall_half(top)), top), SLAB, drop=drop, ch=0.0)
    if hp:
        kit.cast_windows(part, layout.HALL[2], 0.0, min_area=0.12)
    part.markers["smoke_casemate"] = V(wall_half(top) - 0.02, 0.10, top - 0.01)
    return part


def roof(hp, wear):
    part = StructPart("roof", hp, pivot=(0.0, 0.0, layout.ROOF_BOTTOM_Z))
    bottom, top = square(layout.ROOF_BOTTOM), square(layout.ROOF_TOP_HALF)
    band = {key: (TEAM, True) for key in "KFLR"}
    faces = part.box(rect_pts(bottom, layout.ROOF_BOTTOM_Z, top, layout.ROOF_TOP), SLAB, drop=(), roles=band, ch=0.0)
    decorate_roof(part, faces)
    return part


def decorate_roof(part, faces):
    if not part.hp:
        return
    for key, face in faces.items():
        if not face.is_valid or face.calc_area() <= 0.035:
            continue
        if key == "T":
            part.panelize(face, 0.3)
        else:
            part.bolt_ring(face, 0.12, inset=0.03)


def collar(hp, wear):
    part = StructPart("collar", hp, pivot=(0.0, 0.0, layout.ROOF_TOP))
    segments = layout.COLLAR_SEGMENTS
    faces = part.cyl(V(0, 0, layout.ROOF_TOP), V(0, 0, layout.COLLAR_TOP), layout.COLLAR_R0, layout.COLLAR_R1, segs=segments, region=IRON)
    bmesh.ops.delete(part.bm, geom=[faces[segments]], context="FACES_ONLY")
    if hp and faces[segments + 1].is_valid:
        part.bolt_ring(faces[segments + 1], 0.12, inset=0.03)
    return part


def horizontal_first(face):
    a, b = face.verts[1].co - face.verts[0].co, face.verts[3].co - face.verts[0].co
    return abs(a.x) > abs(a.z), a, b


def grid_fractions(face, x_range, z_range):
    """Cut lists (u, v) of split_grid that isolate a port rectangle of an upright face, whichever way its vertices run."""
    along_x, a, b = horizontal_first(face)
    origin = face.verts[0].co
    (u_axis, u_span, u_origin), (v_axis, v_span, v_origin) = ((0, a.x, origin.x), (2, b.z, origin.z)) if along_x else ((2, a.z, origin.z), (0, b.x, origin.x))
    bounds = (x_range, z_range) if along_x else (z_range, x_range)
    cuts = [sorted((value - origin_value) / span for value in pair) for pair, span, origin_value in zip(bounds, (u_span, v_span), (u_origin, v_origin))]
    return [[0.0, *cut, 1.0] for cut in cuts]


def gun_port(part, front):
    """A square pocket in the front face, deep enough for the recoil of the barrel; the barrel rear runs in it."""
    us, vs = grid_fractions(front, (-layout.PORT_HALF_X, layout.PORT_HALF_X), layout.PORT_Z)
    cells = part.split_grid(front, us, vs)
    part.bm.normal_update()
    part.recess([cells[(1, 1)]], layout.PORT_DEPTH, layout.PORT_WALL, GLASS)


def brow(part):
    half, front, low = layout.TURRET_HALF_X - 0.02, layout.TURRET_FRONT, layout.PORT_Z[1] + 0.01
    part.box(box_pts(-half, half, front, front + 0.05, low, layout.TURRET_TOP), IRON, drop=("B", "K"), ch=0.0, bolts=0.08)


def cheeks(part):
    """Two armour wedges on the front corners of the gun house, flanking the port; their back is the front face."""
    inner, outer, proud_low, proud_high = CHEEK
    front = layout.TURRET_FRONT
    for sign in (-1, 1):
        x0, x1 = sorted((sign * inner, sign * outer))
        pts = rect_pts((x0, x1, front, front + proud_low), layout.COLLAR_TOP + 0.04, (x0, x1, front, front + proud_high), layout.PORT_Z[1])
        part.box(pts, IRON, drop=("B", "K"), ch=0.0, bolts=0.07)


def sight(part):
    """A sighting hood on the roof of the gun house: a low frustum with a glass slit on its front face."""
    (x0, x1), (y0, y1) = SIGHT_X, SIGHT_Y
    taper = 0.015
    pts = rect_pts((x0, x1, y0, y1), layout.TURRET_TOP, (x0 + taper, x1 - taper, y0 + taper, y1 - taper), layout.SIGHT_TOP)
    faces = part.box(pts, IRON, drop=("B",), ch=0.0)
    if part.hp and faces["F"].is_valid:
        part.cut_rect(faces["F"], 0.3, 0.7, 0.55, 0.8, 0.01, GLASS)


def turret(hp, wear):
    part = StructPart("turret", hp, pivot=layout.TURRET_PIVOT)
    half, back, front = layout.TURRET_HALF_X, layout.TURRET_BACK, layout.TURRET_FRONT
    bottom, top = (-half, half, back, front), (-half, half, layout.TURRET_REAR_TOP, front)
    shield = {"T": (TEAM, True)}
    faces = part.box(rect_pts(bottom, layout.COLLAR_TOP, top, layout.TURRET_TOP), IRON, drop=("B",), roles=shield, ch=0.0)
    gun_port(part, faces["F"])
    brow(part)
    cheeks(part)
    sight(part)
    part.markers["smoke_turret"] = V(-0.10, -0.05, layout.TURRET_TOP)
    return part


def rod(part, y0, y1, radius0, radius1, drop):
    """A barrel section along Y on the barrel axis; its end caps are dropped where another section continues."""
    axis = layout.BARREL_AXIS_Z
    segments = 8
    faces = part.cyl(V(0, y0, axis), V(0, y1, axis), radius0, radius1, segs=segments, region=IRON)
    bmesh.ops.delete(part.bm, geom=[faces[segments + index] for index, dropped in enumerate(drop) if dropped], context="FACES_ONLY")


def barrel(hp, wear):
    part = StructPart("barrel", hp, pivot=layout.BARREL_PIVOT)
    for y0, y1, r0, r1, drop in BARREL_RINGS:
        rod(part, y0, y1, r0, r1, drop)
    part.markers["anchor_muzzle"] = V(0.0, layout.BARREL_MUZZLE, layout.BARREL_AXIS_Z)
    return part


def flared_cap(centre, half, z0, z1, flare):
    """A lid whose underside is the plan of the body below it (welded to it) and whose top overhangs by `flare`."""
    (cx, cy), (hx, hy) = centre, half
    return rect_pts((cx - hx, cx + hx, cy - hy, cy + hy), z0, (cx - hx - flare, cx + hx + flare, cy - hy - flare, cy + hy + flare), z1)


def hatch(hp, wear):
    (cx, cy), (hx, hy) = layout.HATCH_AT, HATCH_HALF
    part = StructPart("hatch", hp, pivot=(cx, cy, layout.ROOF_TOP))
    mid = layout.ROOF_TOP + 0.02
    part.box(box_pts(cx - hx, cx + hx, cy - hy, cy + hy, layout.ROOF_TOP, mid), SLAB, drop=("B", "T"), ch=0.0)
    part.box(flared_cap((cx, cy), (hx, hy), mid, layout.HATCH_TOP, 0.01), IRON, ch=0.0, bolts=0.07)
    return part


def vent(hp, wear):
    (cx, cy), (hx, hy) = layout.VENT_AT, VENT_HALF
    part = StructPart("vent", hp, pivot=(cx, cy, layout.ROOF_TOP))
    cap = layout.VENT_TOP - 0.02
    part.box(box_pts(cx - hx, cx + hx, cy - hy, cy + hy, layout.ROOF_TOP, cap), SLAB, drop=("B", "T"), ch=0.0, relief=0.3)
    part.box(flared_cap((cx, cy), (hx, hy), cap, layout.VENT_TOP, 0.015), IRON, ch=0.0)
    return part


def turned(points, quarter_turns):
    """The points turned about the vertical axis in steps of 90 degrees."""
    turns = [(1, 0), (0, 1), (-1, 0), (0, -1)][quarter_turns % 4]
    return [V(p.x * turns[0] - p.y * turns[1], p.x * turns[1] + p.y * turns[0], p.z) for p in points]


def corbel_rect(z, centre):
    return (wall_half(z), CORBEL_DEPTH_TO, centre - CORBEL_WIDTH / 2, centre + CORBEL_WIDTH / 2)


def corbels(hp, wear):
    """Brackets under the roof eave, three on each wall; the wall face and the roof soffit are contacts and are dropped."""
    part = StructPart("corbels", hp, pivot=(0.0, 0.0, CORBEL_BOTTOM))
    for side, centres in CORBEL_SITES.items():
        for centre in centres:
            pts = rect_pts(corbel_rect(CORBEL_BOTTOM, centre), CORBEL_BOTTOM, corbel_rect(layout.ROOF_BOTTOM_Z, centre), layout.ROOF_BOTTOM_Z)
            part.box(turned(pts, side), SLAB, drop=("L", "T"), ch=0.0)
    return part


def bracket(part, y, z):
    """A steel arm from the battered wall to the rail; its wall side lies in the wall plane."""
    x0, x1 = layout.LADDER_X
    bottom, top = (wall_half(z), x0, y - BRACKET_WIDTH / 2, y + BRACKET_WIDTH / 2), (wall_half(z + BRACKET_THICK), x0, y - BRACKET_WIDTH / 2, y + BRACKET_WIDTH / 2)
    part.box(rect_pts(bottom, z, top, z + BRACKET_THICK), IRON, drop=("L", "R"), ch=0.0)


def ladder(hp, wear):
    x0, x1 = layout.LADDER_X
    part = StructPart("ladder", hp, pivot=(x0, sum(layout.LADDER_Y) / 2, LADDER_FOOT))
    for y in layout.LADDER_Y:
        part.box(box_pts(x0, x1, y - RAIL_WIDTH / 2, y + RAIL_WIDTH / 2, LADDER_FOOT, layout.LADDER_TOP), IRON, drop=("B",), ch=0.0)
        for z in BRACKET_Z:
            bracket(part, y, z)
    low, high = layout.LADDER_Y[0] + RAIL_WIDTH / 2, layout.LADDER_Y[1] - RAIL_WIDTH / 2
    for z in RUNG_Z:
        part.box(box_pts(x0 + 0.005, x1 - 0.005, low, high, z, z + RUNG_THICK), IRON, drop=("K", "F"), ch=0.0)
    return part


def rubble(hp, name, centre, size, yaw, kind):
    """A fallen piece lying on the stump; the TEAM band of the roof and the TEAM top of the shield stay TEAM, scorched."""
    part = StructPart(name, hp, pivot=(*centre, layout.STUMP_TOP))
    sx, sy, sz = size
    x, y = centre
    base = (x - sx / 2, x + sx / 2, y - sy / 2, y + sy / 2)
    team = "KFLR" if kind == "cap" else "T"
    top = (base[0] + 0.03, base[1] - 0.03, base[2] + 0.03, base[3] - 0.03) if kind == "cap" else base
    part.box(rect_pts(base, layout.STUMP_TOP, top, layout.STUMP_TOP + sz), SLAB if kind == "cap" else IRON, roles={key: (TEAM, True) for key in team}, ch=0.0)
    part.rotate("Z", yaw, (x, y, layout.STUMP_TOP))
    return part


def rest_parts(hp, wear):
    parts = [footing(hp, wear), plinth(hp, wear), casemate(hp, wear), corbels(hp, wear), roof(hp, wear), collar(hp, wear), turret(hp, wear), barrel(hp, wear)]
    parts += [hatch(hp, wear), vent(hp, wear), ladder(hp, wear)]
    if layout.STATE[wear].get("rubble"):
        parts += [rubble(hp, *entry) for entry in RUBBLE]
    return [part for part in parts if not layout.is_gone(wear, part.name)]


def build(hp, wear):
    parts = rest_parts(hp, wear)
    anchors = pose.assemble(parts, layout.STATE[wear], NODE_PARTS, PARENT, axis_of)
    return parts, anchors
