"""Meridian refinery geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns StructPart objects (bmesh in world space, +Y forward, tiles, z 0 at the slab underside) and the effect
anchors. The plan, the supports and the damage states are refinery_states'. Every mass is a closed solid on its support: a roof
or cap sits exactly on the top ring of its body and both contact faces are dropped only while both are settled
(structure_pose.resting); a body whose roof is gone keeps its top. Silo, tanks and cap are revolved rings (`drum`), so the cap's
bottom ring is the silo's top ring vertex for vertex. Only the gantry head moves (a node move along Z); its sleeves, beam, hood and chute
overlap each other or the posts, and no face of the head lies on a face of another part. Face layers: region, team, part (harvester_geo).
"""

import math

import refinery_footing
import refinery_states as layout
import structure_kit as kit
import structure_pose as pose
from harvester_geo import GLASS, IRON, SLAB, TEAM, V, box_pts, rect_pts
from refinery_states import (
    BEAM_HALF_X, BEAM_HOOD_END, BEAM_Z, CAP_RADIUS_TOP, CAP_TOP, CHUTE_BOTTOM, CHUTE_DEPTH, CHUTE_HALF, CHUTE_LEVEL_X, CHUTE_RAMP_END_BOTTOM, CHUTE_RAMP_X, CORE, DOCK_AT, DOCK_Z, DECK, FLOOR, FOOTPRINT, GALLERY_BOTTOM, GALLERY_DEPTH, GALLERY_HALF, GALLERY_X, BIN, BIN_FLOOR, BIN_WALL, HOOD_BOTTOM,
    HOOD_TOP, HOOD_Z, LANE_HALF, LEG_HALF, LEG_TOP, LEG_X, LEG_Y, MASSES, ROOF_FASCIA, ROOF_OF, ROOF_RISE, ROOF_RUN, SILO_CENTRE, SILO_RADIUS, SILO_SEGS,
    SLEEVE_HALF, SLEEVE_Z, STACK_CENTRE, STACK_SIZE, STEP_OUTSET, STEP_RISE, TANK_DOME, TANK_RADIUS, TANK_SEGS, TANK_SITES, TANK_TOP,
    VENT_TOP,
)
from structure_kit import GROOVE, StructPart

PARENT, ANCHOR_HOSTS, NODE_PARTS = layout.PARENT, layout.ANCHOR_HOSTS, layout.NODE_PARTS
node_transforms = pose.node_transforms
INGOT_BOX, INGOT_TOP_BOX = (0.14, 0.12), (0.10, 0.08)
SILO_TURN = math.pi / 12
VENT_HALF, VENT_BOTTOM = 0.07, 1.12
TEAM_SIDES = {key: (TEAM, True) for key in "KFLR"}
MASS_RELIEF = 0.36
SLOT_INGOT = "ingot_1"
SMOKE_OF = {"shed_n": "smoke_shed", "tower": "smoke_tower"}


def is_designed_finding(wear, parts, finding):
    return False


def floor_of(_x, _y):
    return FLOOR


def flat(z):
    return lambda _x, _y: z


def drum(part, centre, segs, rings, region, drop=("B",), team=False, rot=0.0):
    """A closed solid of stacked rings: (radius, height of the ring at x, y) from bottom to top; returns the side faces."""
    cx, cy = centre
    verts = []
    for radius, z_at in rings:
        ring = []
        for k in range(segs):
            angle = rot + 2 * math.pi * k / segs
            x, y = cx + radius * math.cos(angle), cy + radius * math.sin(angle)
            ring.append(part.bm.verts.new(V(x, y, z_at(x, y))))
        verts.append(ring)
    sides = []
    for low, high in zip(verts, verts[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            sides.append(part.face([low[i], low[j], high[j], high[i]], TEAM if team else region, team))
    caps = {"B": part.face(verts[0][::-1], region), "T": part.face(verts[-1], TEAM if team else region, team)}
    for key in drop:
        part.bm.faces.remove(caps.pop(key))
    return sides


def plinth_outer():
    return kit.outset_rect(CORE, STEP_OUTSET)


def footing(hp, wear):
    part = refinery_footing.lane_footing(hp, FOOTPRINT, plinth_outer(), LANE_HALF)
    part.markers["anchor_dock"] = V(*DOCK_AT, DOCK_Z)
    return part


def plinth(hp, wear):
    """A step ring around the core and the core slab on it; the core stands on the ring and the space under it is a void."""
    part = StructPart("plinth", hp, pivot=(0.0, 0.0, DECK))
    z = DECK + STEP_RISE
    for a, b, c, d, drop in kit.ring_pieces(plinth_outer(), CORE, hide_inner=True):
        part.box(box_pts(a, b, c, d, DECK, z), SLAB, drop=drop, ch=0.0)
    part.box(box_pts(*CORE, z, FLOOR), SLAB, drop=("B",), ch=0.0)
    return part


def mass_body(hp, wear, name):
    """A body mass on the floor: its top face is dropped while its roof is settled on it."""
    state = layout.STATE[wear]
    roof_name = ROOF_OF.get(name)
    drop = ("B",) + (pose.resting(state, name, ("T",), roof_name) if roof_name else ())
    x0, x1, y0, y1 = MASSES[name]
    part = StructPart(name, hp, pivot=((x0 + x1) / 2, (y0 + y1) / 2, FLOOR))
    part.box([V(*p) for p in layout.mass_pts(wear, name)], SLAB, drop=drop, ch=0.0, relief=MASS_RELIEF)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    if name in SMOKE_OF:
        part.markers[SMOKE_OF[name]] = V(cx, cy, layout.top_at(wear, name, cx, cy) + 0.03)
    return part


def lid_details(part, faces):
    if not part.hp:
        return
    for key, face in faces.items():
        if not face.is_valid or face.calc_area() <= 0.035:
            continue
        if key == "T":
            part.panelize(face, 0.3)
        elif face[part.team] > 0.5:
            part.bolt_ring(face, 0.12, inset=0.03)


def roof(hp, wear, mass):
    """A roof exactly on the top rectangle of its body: a vertical fascia band and a sloped lid; on the sheds both are TEAM."""
    name, state = ROOF_OF[mass], layout.STATE[wear]
    bottom = MASSES[mass]
    team = mass != "tower"
    z0 = layout.BODY_TOPS[mass]
    z1 = z0 + ROOF_FASCIA
    part = StructPart(name, hp, pivot=((bottom[0] + bottom[1]) / 2, (bottom[2] + bottom[3]) / 2, z0))
    part.box(box_pts(*bottom, z0, z1), SLAB, drop=pose.resting(state, name, ("B",), mass) + ("T",), roles=TEAM_SIDES if team else None, ch=0.0)
    run = ROOF_RUN if team else 0.05
    lid = part.box(rect_pts(bottom, z1, kit.inset_rect(bottom, run), z1 + ROOF_RISE), SLAB, drop=("B",), roles=TEAM_SIDES if team else None, ch=0.0)
    lid_details(part, lid)
    return part


def roof_top(mass):
    return layout.BODY_TOPS[mass] + ROOF_FASCIA + ROOF_RISE


def monitor(hp, wear):
    x0, x1, y0, y1, height = layout.MONITOR
    z0 = roof_top("shed_n")
    part = StructPart("monitor", hp, pivot=((x0 + x1) / 2, (y0 + y1) / 2, z0))
    faces = part.box(box_pts(x0, x1, y0, y1, z0, z0 + height), SLAB, drop=pose.resting(layout.STATE[wear], "monitor", ("B",)), ch=0.0)
    if part.hp and faces["K"].is_valid:
        part.cut_rect(faces["K"], 0.08, 0.92, 0.30, 0.75, 0.012, GLASS)
    return part


def roof_vent(hp, wear, name):
    x, y = layout.VENT_SITES[name]
    z0 = roof_top("shed_n")
    part = StructPart(name, hp, pivot=(x, y, z0))
    faces = part.box(box_pts(x - 0.06, x + 0.06, y - 0.05, y + 0.05, z0, z0 + 0.08), IRON, drop=pose.resting(layout.STATE[wear], name, ("B",)), ch=0.0)
    if part.hp and faces["K"].is_valid:
        part.slots(faces["K"], 4, 0.006, IRON)
    return part


def stack(hp, wear):
    state = layout.STATE[wear]
    top = state.get("stack_top")
    return kit.stub_stack(hp, STACK_CENTRE, roof_top("shed_s"), STACK_SIZE, top or layout.STACK_TOP, cap=not top,
                          base_drop=pose.resting(state, "stack", ("B",)))


def stack_guys(hp, wear):
    return kit.guy_anchors(hp, layout.GUY_SITES, roof_top("shed_s"), name="stack_guys")


def silo_top(wear):
    return lambda x, y: layout.top_at(wear, "silo", x, y)


def silo(hp, wear):
    state = layout.STATE[wear]
    part = StructPart("silo", hp, pivot=(*SILO_CENTRE, FLOOR))
    drop = ("B",) + pose.resting(state, "silo", ("T",), "silo_cap")
    top_z = silo_top(wear)
    sides = drum(part, SILO_CENTRE, SILO_SEGS, [(SILO_RADIUS, floor_of), (SILO_RADIUS, top_z)], SLAB, drop=drop, rot=SILO_TURN)
    if hp:
        for face in sides:
            part.panelize(face, 0.3)
    if "silo" in state.get("top", {}):
        part.markers["smoke_silo"] = V(*SILO_CENTRE, top_z(*SILO_CENTRE) + 0.03)
    return part


def silo_cap(hp, wear):
    """The TEAM cone on the silo: its bottom ring is the silo's top ring; a steel vent stands through its top."""
    state, base = layout.STATE[wear], layout.BODY_TOPS["silo"]
    part = StructPart("silo_cap", hp, pivot=(*SILO_CENTRE, base))
    rings = [(SILO_RADIUS, flat(base)), (CAP_RADIUS_TOP, flat(CAP_TOP))]
    drop = pose.resting(state, "silo_cap", ("B",), "silo")
    drum(part, SILO_CENTRE, SILO_SEGS, rings, SLAB, drop=drop, team=True, rot=SILO_TURN)
    drum(part, SILO_CENTRE, 8, [(VENT_HALF, flat(VENT_BOTTOM)), (VENT_HALF, flat(VENT_TOP))], IRON, drop=("B",))
    return part


def tank(hp, wear, name):
    x, y = TANK_SITES[name]
    part = StructPart(name, hp, pivot=(x, y, FLOOR))
    rings = [(TANK_RADIUS, floor_of), (TANK_RADIUS, flat(TANK_TOP)), (TANK_RADIUS * 0.55, flat(TANK_DOME))]
    drum(part, (x, y), TANK_SEGS, rings, IRON, rot=math.pi / TANK_SEGS)
    return part


def course_grooves(part, face, courses):
    """Horizontal ingot courses on a y-facing quad: thin recessed strips between the courses."""
    cells = part.split_grid(face, [0.0, 1.0], [i / courses for i in range(courses + 1)])
    part.recess(list(cells.values()), 0.007, 0.012, GROOVE)


def ingot_stack(hp, wear, name):
    """A stepped stack of cast ingots: a wide base course and a narrower top course."""
    x, y = layout.INGOT_SITES[name]
    base_h, top_h = layout.INGOT_HEIGHTS[name]
    part = StructPart(name, hp, pivot=(x, y, DECK))
    (bx, by), (tx, ty) = INGOT_BOX, INGOT_TOP_BOX
    base = part.box(box_pts(x - bx / 2, x + bx / 2, y - by / 2, y + by / 2, DECK, DECK + base_h), GROOVE, drop=("B",), ch=0.0)
    top = part.box(box_pts(x - tx / 2, x + tx / 2, y - ty / 2, y + ty / 2, DECK + base_h, DECK + base_h + top_h), GROOVE, drop=("B",), ch=0.0)
    if part.hp:
        for faces, courses in ((base, 4), (top, 2)):
            for key in "KF":
                course_grooves(part, faces[key], courses)
    if name == SLOT_INGOT:
        part.markers["anchor_ingot_slot"] = V(x, y, DECK + base_h + top_h)
    return part


def gallery_bottom(x):
    (z_west, z_east), (x_west, x_east) = GALLERY_BOTTOM, GALLERY_X
    return z_west + (z_east - z_west) * (x - x_west) / (x_east - x_west)


def gallery(hp, wear):
    """The inclined conveyor gallery: both ends sink into the silo and the intake tower, so their end faces are dropped."""
    x_west, x_east = GALLERY_X
    part = StructPart("gallery", hp, pivot=(x_west, 0.0, gallery_bottom(x_west)))
    half = GALLERY_HALF
    bottom = [V(x, y, gallery_bottom(x)) for x, y in ((x_west, -half), (x_east, -half), (x_east, half), (x_west, half))]
    part.box(bottom + [V(p.x, p.y, p.z + GALLERY_DEPTH) for p in bottom], SLAB, drop=("L", "R"), ch=0.0, relief=MASS_RELIEF)
    return part


def gallery_posts(hp, wear):
    part = StructPart("gallery_posts", hp, pivot=(layout.POST_SITES[0], 0.0, FLOOR))
    half = layout.POST_HALF
    for x in layout.POST_SITES:
        top = gallery_bottom(x) + 0.05
        part.box(box_pts(x - half, x + half, -half, half, FLOOR, top), IRON, drop=("B",), ch=0.0)
    return part


def intake_bin(hp, wear):
    """An open-top hopper on the east face of the tower: a floor, a wall on each side and one on the east; the tower is its west wall.

    The floor's top is dropped and its well is the quad between the walls, so no face lies under a wall."""
    x0, x1, y0, y1, z0, z1 = BIN
    part = StructPart("intake_bin", hp, pivot=(x0, 0.0, z0))
    floor_top = z0 + BIN_FLOOR
    inner = (x0, x1 - BIN_WALL, y0 + BIN_WALL, y1 - BIN_WALL)
    part.box(box_pts(x0, x1, y0, y1, z0, floor_top), IRON, drop=("L", "T"), ch=0.0)
    part.face([V(inner[0], inner[2], floor_top), V(inner[1], inner[2], floor_top), V(inner[1], inner[3], floor_top), V(inner[0], inner[3], floor_top)], IRON)
    part.box(box_pts(x0, x1, y0, inner[2], floor_top, z1), IRON, drop=("B", "L"), ch=0.0)
    part.box(box_pts(x0, x1, inner[3], y1, floor_top, z1), IRON, drop=("B", "L"), ch=0.0)
    east = part.box(box_pts(inner[1], x1, inner[2], inner[3], floor_top, z1), IRON, drop=("B", "K", "F"), ch=0.0)
    if part.hp and east["R"].is_valid:
        part.slots(east["R"], 6, 0.008, IRON)
    return part


def gantry_legs(hp, wear):
    """Two steel posts on the dock deck, tall enough to keep the sleeves of the head in every position of its travel."""
    part = StructPart("gantry_legs", hp, pivot=(LEG_X, 0.0, DECK))
    for side in (-1, 1):
        part.box(box_pts(LEG_X - LEG_HALF, LEG_X + LEG_HALF, side * LEG_Y - LEG_HALF, side * LEG_Y + LEG_HALF, DECK, LEG_TOP), IRON, drop=("B",), ch=0.0, bolts=0.1)
    return part


def chute_box(part, x_span, bottom_at, drop):
    """A chute piece of constant depth, bottom rising from west to east along `bottom_at`; a sloped box."""
    west, east = x_span
    bottom = [V(x, y, bottom_at(x)) for x, y in ((west, -CHUTE_HALF), (east, -CHUTE_HALF), (east, CHUTE_HALF), (west, CHUTE_HALF))]
    part.box(bottom + [V(p.x, p.y, p.z + CHUTE_DEPTH) for p in bottom], IRON, drop=drop, ch=0.0)


def ramp_bottom(x):
    (x_west, x_east), (z_west, z_east) = CHUTE_RAMP_X, (CHUTE_RAMP_END_BOTTOM, CHUTE_BOTTOM)
    return z_west + (z_east - z_west) * (x - x_west) / (x_east - x_west)


def sleeve_and_beam(part, side):
    y = side * LEG_Y
    part.box(box_pts(LEG_X - SLEEVE_HALF, LEG_X + SLEEVE_HALF, y - SLEEVE_HALF, y + SLEEVE_HALF, *SLEEVE_Z), IRON, drop=(), ch=0.0, bolts=0.08)
    ends = sorted((side * BEAM_HOOD_END, y))
    part.box(box_pts(LEG_X - BEAM_HALF_X, LEG_X + BEAM_HALF_X, *ends, *BEAM_Z), IRON, drop=(), ch=0.0, bolts=0.1)


def gantry_head(hp, wear):
    """Sleeves round both posts, a beam from each sleeve into the hood, the funnel hood over the hopper and the chute running west from it
    (one moving part): a level run over the harvester's tail, then a ramp to the intake bin on the tower."""
    part = StructPart("gantry_head", hp, pivot=layout.head_pivot())
    for side in (-1, 1):
        sleeve_and_beam(part, side)
    part.box(rect_pts(HOOD_BOTTOM, HOOD_Z[0], HOOD_TOP, HOOD_Z[1]), IRON, drop=(), ch=0.0, bolts=0.1)
    chute_box(part, CHUTE_LEVEL_X, lambda _x: CHUTE_BOTTOM, ("L",))
    chute_box(part, CHUTE_RAMP_X, ramp_bottom, ("R",))
    part.markers["anchor_unload_dust"] = V(LEG_X, 0.0, HOOD_Z[0])
    return part


def rubble(hp, name, centre, size, yaw, kind):
    """A fallen piece lying on the floor; the TEAM piece is the silo cap's sloped band."""
    part = StructPart(name, hp, pivot=(*centre, FLOOR))
    sx, sy, sz = size
    x, y = centre
    base = (x - sx / 2, x + sx / 2, y - sy / 2, y + sy / 2)
    if kind == "team":
        part.box(rect_pts(base, FLOOR, kit.inset_rect(base, 0.09), FLOOR + sz), SLAB, drop=("B",), roles=TEAM_SIDES, ch=0.0)
    else:
        part.box(box_pts(*base, FLOOR, FLOOR + sz), SLAB, drop=("B",), ch=0.015)
    part.rotate("Z", yaw, (x, y, FLOOR))
    return part


def rest_parts(hp, wear):
    parts = [footing(hp, wear), plinth(hp, wear), silo(hp, wear), silo_cap(hp, wear)]
    parts += [mass_body(hp, wear, "tower"), roof(hp, wear, "tower"), intake_bin(hp, wear), gallery_posts(hp, wear), gallery(hp, wear)]
    parts += [mass_body(hp, wear, "shed_n"), roof(hp, wear, "shed_n"), monitor(hp, wear)]
    parts += [roof_vent(hp, wear, name) for name in layout.VENT_SITES]
    parts += [mass_body(hp, wear, "shed_s"), roof(hp, wear, "shed_s"), stack(hp, wear), stack_guys(hp, wear)]
    parts += [ingot_stack(hp, wear, name) for name in layout.INGOT_SITES]
    parts += [tank(hp, wear, name) for name in TANK_SITES]
    parts += [gantry_legs(hp, wear), gantry_head(hp, wear)]
    present = layout.STATE[wear].get("rubble", ())
    parts += [rubble(hp, *entry) for entry in layout.RUBBLE if entry[0] in present]
    return [part for part in parts if not layout.is_gone(wear, part.name)]


def build(hp, wear):
    parts = rest_parts(hp, wear)
    anchors = pose.assemble(parts, layout.STATE[wear], NODE_PARTS, PARENT, lambda name: (0.0, 1.0, 0.0))
    return parts, anchors
