"""Meridian factory geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns StructPart objects (bmesh in world space, +Y forward, tiles, z 0 at the slab underside) and the
effect anchors. The lifting-bay gate faces south (-Y) and is tall enough for the harvester; its four door leaves part sideways into the wall
wings and lap at the meeting stiles. The chimney stands on the east roof section, a bridge crane runs on two runway beams over the
middle roof section (which spans the gate and its frame jambs), a stair climbs the west wall to the eave and every roof section
overhangs the north wall and the middle one hangs a vertical TEAM skirt down it. Wear 100/60/25/0 (0 = wreck) comes from factory_states:
roof sections shift or hinge, wall tops fall, fallen pieces appear. The east section sags: it hinges about the joint edge and its
free end rests on wall tops cut to its underside. Children (vents, crane, chimney) ride their parent's pose;
the door leaves and the crane animate, so their meshes stay at rest around their pivot and their damage is the node transform.
Face dropping has one rule, structure_pose.resting: a moved part keeps every face, a face is dropped only while the part and
every other part that hides it are settled. Face layers: region, team, part (harvester_geo).
"""

import factory_states as layout
import structure_kit as kit
import structure_pose as pose
from factory_states import (
    DOOR_GAP, DOOR_LAYER, DOOR_LEAVES, DOOR_SETBACK, DOOR_SINK, FLOOR, FRAME_WIDTH, GATE, GATE_TOP, HALL, JOINT, LID_TOP, PLINTH_OUTSETS,
    PLINTH_RUN, STACK_CENTRE, STACK_SIZE, STACK_TOP, WALL_THICKNESS, WALL_TOP,
)
from harvester_geo import IRON, SLAB, TEAM, V, box_pts, rect_pts
from structure_kit import StructPart

FOOTPRINT = (-1.5, 1.5, -1.0, 1.0)
LIDS = ((HALL[0], -JOINT), (-JOINT, JOINT), (JOINT, HALL[1]))
PARENT, ANCHOR_HOSTS, NODE_PARTS = layout.PARENT, layout.ANCHOR_HOSTS, layout.NODE_PARTS
node_transforms = pose.node_transforms


def is_designed_finding(wear, parts, finding):
    return pose.is_hinge_wedge(layout.STATE[wear], parts, layout.axis_of, finding)


BEAM_YS, BEAM_Z, BEAM_HALF = (-0.14, 0.34), (1.40, 1.47), 0.04
POST_X, POST_HALF = 0.50, 0.035
CRANE_X, CRANE_Y = -0.34, 0.10
BRIDGE_Z, BRIDGE_HALF = (1.34, 1.43), 0.07
ARM_TIP, HOOK_Y, HOOK_Z, CABLE_HALF = -0.76, -0.66, (1.06, 1.16), 0.012
VENT_SITES = ((-0.84, -0.10), (-0.84, 0.30))
PILASTER_HALF, PILASTER_DEPTH, PILASTER_BATTER = 0.07, 0.08, 0.03
PILASTER_SITES = {
    "pilaster_S0": ("S", -0.86), "pilaster_S1": ("S", 0.86), "pilaster_N0": ("N", -0.90), "pilaster_N2": ("N", 0.90), "pilaster_E": ("E", 0.10),
}
EAVE, SKIRT_DROP = 0.05, 0.20
SMOKE_BREAK_Y = 0.45
STAIR_STEPS = 11
STAIR_RUNS = (0.05,) * (STAIR_STEPS - 1) + (0.14,)
STAIR_START, STAIR_RISE = -0.30, (WALL_TOP - FLOOR) / STAIR_STEPS
WALL_SIDES = {"S": (0, -1, HALL[2], "F"), "N": (0, 1, HALL[3], "K"), "E": (1, 0, HALL[1], "L"), "W": (-1, 0, HALL[0], "R")}
RUBBLE = (
    ("rubble_0", (0.05, 0.25), (0.36, 0.28, 0.14), 18.0, SLAB),
    ("rubble_1", (-0.55, 0.08), (0.46, 0.34, 0.08), 24.0, TEAM),
    ("rubble_2", (0.20, -0.08), (0.50, 0.07, 0.07), 20.0, IRON),
)


def station_pairs():
    """(outer, inner) plan points of every wall station; inner is the outer pulled in by the wall thickness."""
    x0, x1, y0, y1 = HALL
    pairs = []
    for x, y in layout.STATIONS:
        ix = x - WALL_THICKNESS if x == x1 else x + WALL_THICKNESS if x == x0 else x
        iy = y - WALL_THICKNESS if y == y1 else y + WALL_THICKNESS if y == y0 else y
        pairs.append(((x, y), (ix, iy)))
    return pairs


def footing(hp, wear):
    return kit.footing_course(hp, FOOTPRINT, kit.outset_rect(HALL, PLINTH_OUTSETS[0]))


def plinth(hp, wear):
    rise = (FLOOR - kit.DECK_HEIGHT) / len(PLINTH_OUTSETS)
    return kit.plinth_steps(hp, HALL, GATE, WALL_THICKNESS, rises=(rise,) * len(PLINTH_OUTSETS), outsets=PLINTH_OUTSETS, run=PLINTH_RUN)


def covered_strips(wear, heights):
    """Wall strips whose top is hidden under a roof section that is settled or rests on the walls, while the wall reaches it."""
    state = layout.STATE[wear]
    return {
        i for i, lid in enumerate(layout.LID_OF_STRIP)
        if pose.hides(state, f"roof_{lid}", "walls") and reaches_roof(wear, heights, i) and reaches_roof(wear, heights, i + 1)
    }


def reaches_roof(wear, heights, station):
    return abs(heights[station] - layout.seat_height(wear, layout.STATIONS[station][0])) < 1e-9


def points_heights(wear, heights, points, spans):
    """Top height of every point of a chamfered run; where the wall meets the roof it follows the roof underside at the point."""
    out = []
    for station, (first, last) in enumerate(spans):
        seated = reaches_roof(wear, heights, station)
        out += [layout.seat_height(wear, points[k][0]) if seated else heights[station] for k in range(first, last + 1)]
    return out


def expanded_cover(covered, spans):
    """Cover on the chamfered runs: each strip's straight run, and a corner cut when both strips around it are covered."""
    out = {spans[i][1]: 1.0 for i in covered}
    for k, (first, last) in enumerate(spans):
        if first != last and k - 1 in covered and k in covered:
            out[first] = 1.0
    return out


def wall_top_at(heights, y):
    """Height of the west wall top at y (it runs from station 7 on the north end to station 8 on the south end)."""
    (_, y_north), (_, y_south) = layout.STATIONS[7], layout.STATIONS[8]
    return heights[7] + (heights[8] - heights[7]) * (y_north - y) / (y_north - y_south)


def walls(hp, wear):
    part = StructPart("walls", hp, pivot=(0.0, 0.12, FLOOR))
    pairs = station_pairs()
    heights = layout.wall_heights(wear)
    caps = None if layout.is_gone(wear, "wall_header") else (min(heights[0], GATE_TOP), min(heights[-1], GATE_TOP))
    outer, inner, spans = kit.chamfer_corners([p[0] for p in pairs], [p[1] for p in pairs], kit.CORNER_CHAMFER)
    stretched = points_heights(wear, heights, outer, spans)
    inner_stretched = points_heights(wear, heights, inner, spans)
    covered = expanded_cover(covered_strips(wear, heights), spans)
    kit.wall_chain(part, outer, inner, FLOOR, stretched, cap_heights=caps, covered_tops=covered, relief=0.36, inner_heights=inner_stretched)
    part.markers["smoke_hall"] = V(-0.80, -0.12, FLOOR + 0.25)
    part.markers["smoke_break"] = V(-1.04, SMOKE_BREAK_Y, wall_top_at(heights, SMOKE_BREAK_Y) + 0.03)
    return part


def wall_header(hp, wear):
    state, heights = layout.STATE[wear], layout.wall_heights(wear)
    part = StructPart("wall_header", hp, pivot=(0.0, HALL[2] + WALL_THICKNESS / 2, GATE_TOP))
    drop = ("B",) + (("L",) if heights[-1] == WALL_TOP else ()) + (("R",) if heights[0] == WALL_TOP else ())
    drop += pose.resting(state, "wall_header", ("T",), "roof_1")
    part.box(box_pts(GATE[0], GATE[1], HALL[2], HALL[2] + WALL_THICKNESS, GATE_TOP, WALL_TOP), SLAB, drop=drop, ch=0.0, relief=0.36)
    return part


def lid_rects(index):
    """Bottom and top rectangles of a roof section: the outer sides slope in as the TEAM band, the joints stay vertical."""
    a, b = LIDS[index]
    run, north = layout.FLANK_RUN, HALL[3] + EAVE
    b += layout.LID_REACH if index == len(LIDS) - 1 else 0.0
    return (a, b, HALL[2], north), (a + (run if index == 0 else 0.0), b - (run if index == 2 else 0.0), HALL[2] + run, north - run)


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


def hinge_x(index, bottom):
    """A side section turns about its bottom edge on the middle section; the middle section turns about its centre."""
    return (bottom[1], (bottom[0] + bottom[1]) / 2, bottom[0])[index]


def roof(hp, wear, index):
    state, name = layout.STATE[wear], f"roof_{index}"
    bottom, top = lid_rects(index)
    part = StructPart(name, hp, pivot=(hinge_x(index, bottom), top[2], WALL_TOP))
    drop = pose.resting(state, name, ("L",), f"roof_{index - 1}") if index > 0 else ()
    drop += pose.resting(state, name, ("R",), f"roof_{index + 1}") if index < len(LIDS) - 1 else ()
    team = {key: (TEAM, True) for key in "KFLR"}
    lid_details(part, part.box(rect_pts(bottom, WALL_TOP, top, LID_TOP), SLAB, drop=drop, roles=team, ch=0.0))
    if index == 1:
        skirt(part, bottom)
        part.markers["smoke_roof"] = V(-0.40, CRANE_Y, LID_TOP)
    return part


def skirt(part, bottom):
    """The middle section's north eave hangs down the wall as a vertical TEAM face (the gate frame is the south one)."""
    box = box_pts(bottom[0], bottom[1], HALL[3], bottom[3], WALL_TOP - SKIRT_DROP, WALL_TOP)
    part.box(box, SLAB, drop=("K", "T"), roles={"F": (TEAM, True)}, ch=0.0)


def roof_vent(hp, wear, index):
    x, y = VENT_SITES[index]
    name = f"vent_{index}"
    part = StructPart(name, hp, pivot=(x, y, LID_TOP))
    faces = part.box(box_pts(x - 0.06, x + 0.06, y - 0.07, y + 0.07, LID_TOP, LID_TOP + 0.08), IRON,
                     drop=pose.resting(layout.STATE[wear], name, ("B",)), ch=0.0)
    if part.hp and "K" in faces and faces["K"].is_valid:
        part.slots(faces["K"], 4, 0.006, IRON)
    return part


def runway(hp, wear):
    """Two runway beams along the roof; the bridge wraps them, so their faces stay whole."""
    part = StructPart("runway", hp, pivot=(0.0, CRANE_Y, BEAM_Z[0]))
    for y in BEAM_YS:
        part.box(box_pts(-POST_X - 0.04, POST_X + 0.04, y - BEAM_HALF, y + BEAM_HALF, *BEAM_Z), IRON, drop=(), ch=0.0, bolts=0.1)
    return part


def crane_frame(hp, wear):
    """Four posts carrying the runway beams and a tie across each end; the posts stand on the middle roof section."""
    part = StructPart("crane_frame", hp, pivot=(0.0, CRANE_Y, LID_TOP))
    standing = pose.resting(layout.STATE[wear], "crane_frame", ("B",))
    for y in BEAM_YS:
        for x in (-POST_X, POST_X):
            part.box(box_pts(x - POST_HALF, x + POST_HALF, y - POST_HALF, y + POST_HALF, LID_TOP, BEAM_Z[0]), IRON, drop=standing + ("T",), ch=0.0)
    for x in (-POST_X, POST_X):
        part.box(box_pts(x - POST_HALF, x + POST_HALF, BEAM_YS[0], BEAM_YS[1], BEAM_Z[0] + 0.02, BEAM_Z[1] - 0.02), IRON, drop=("K", "F"), ch=0.0)
    return part


def crane(hp, wear):
    """The bridge wraps both runway beams (no shared face) and reaches over the bay; the hook hangs from its tip on a cable.

    The cable ends inside the bridge and the hook block, so no face of one part lies on a face of another."""
    part = StructPart("crane", hp, pivot=(CRANE_X, CRANE_Y, BRIDGE_Z[1]))
    part.box(box_pts(CRANE_X - BRIDGE_HALF, CRANE_X + BRIDGE_HALF, ARM_TIP, BEAM_YS[1] + 0.12, *BRIDGE_Z), IRON, drop=(), ch=0.0, bolts=0.06)
    part.box(box_pts(CRANE_X - CABLE_HALF, CRANE_X + CABLE_HALF, HOOK_Y - CABLE_HALF, HOOK_Y + CABLE_HALF, HOOK_Z[0] + 0.04, BRIDGE_Z[0] + 0.02), IRON, drop=("T", "B"), ch=0.0)
    part.box(box_pts(CRANE_X - 0.04, CRANE_X + 0.04, HOOK_Y - 0.03, HOOK_Y + 0.03, *HOOK_Z), IRON, drop=(), ch=0.0, bolts=0.05)
    part.markers["anchor_crane_hook"] = V(CRANE_X, HOOK_Y, HOOK_Z[0])
    return part


def gate_frame(hp, wear):
    ruined = layout.STATE[wear].get("frame_top")
    part = kit.gate_frame(hp, HALL[2], GATE, FLOOR, GATE_TOP, width=FRAME_WIDTH, proud=0.07, jamb_top=ruined, team=ruined is None)
    part.markers["anchor_spawn"] = V(0.0, HALL[2] - 0.38, kit.DECK_HEIGHT)
    return part


def door_leaf(hp, wear, name):
    """One door leaf in its layer inside the wall thickness. It reaches into the wall reveal and sinks below the threshold."""
    x0, x1, layer = DOOR_LEAVES[name]
    y0 = HALL[2] + DOOR_SETBACK + layer * (DOOR_LAYER + DOOR_GAP)
    z0 = FLOOR - DOOR_SINK
    part = StructPart(name, hp, pivot=((x0 + x1) / 2, y0 + DOOR_LAYER / 2, (z0 + GATE_TOP) / 2))
    faces = part.box(box_pts(x0, x1, y0, y0 + DOOR_LAYER, z0, GATE_TOP), IRON, drop=(), ch=0.0, bolts=0.12)
    if part.hp and faces["K"].is_valid:
        cells = part.split_grid(faces["K"], [0, 0.1, 0.9, 1], [0, 0.06, 0.94, 1])
        part.recess([cells[(1, 1)]], 0.006, 0.002)
    return part


def stack(hp, wear):
    """The kit stack (square base block, tapering shaft, lipped cap) standing on the east roof section."""
    state = layout.STATE[wear]
    top = state.get("stack_top")
    return kit.stub_stack(hp, STACK_CENTRE, LID_TOP, STACK_SIZE, top or STACK_TOP, cap=not top, base_drop=pose.resting(state, "stack", ("B",)))


def oriented_face(part, points, outward, region=SLAB):
    normal = (points[1] - points[0]).cross(points[2] - points[0])
    part.face(points if normal.dot(V(*outward)) > 0 else points[::-1], region)


def side_stair(hp, wear):
    """A flight of solid steps along the west wall, standing on the inner plinth step; the wall hides its wall side."""
    x_out, x_wall = HALL[0] - PLINTH_OUTSETS[1], HALL[0]
    part = StructPart("side_stair", hp, pivot=(x_out, STAIR_START, FLOOR))
    ys = [STAIR_START + sum(STAIR_RUNS[:i]) for i in range(len(STAIR_RUNS) + 1)]
    tops = [FLOOR + STAIR_RISE * (i + 1) for i in range(len(STAIR_RUNS))]
    for i, top in enumerate(tops):
        below = tops[i - 1] if i else FLOOR
        oriented_face(part, [V(x_out, ys[i], FLOOR), V(x_out, ys[i + 1], FLOOR), V(x_out, ys[i + 1], top), V(x_out, ys[i], top)], (-1, 0, 0))
        oriented_face(part, [V(x_out, ys[i], top), V(x_out, ys[i + 1], top), V(x_wall, ys[i + 1], top), V(x_wall, ys[i], top)], (0, 0, 1))
        oriented_face(part, [V(x_out, ys[i], below), V(x_wall, ys[i], below), V(x_wall, ys[i], top), V(x_out, ys[i], top)], (0, -1, 0))
    oriented_face(part, [V(x_out, ys[-1], FLOOR), V(x_wall, ys[-1], FLOOR), V(x_wall, ys[-1], tops[-1]), V(x_out, ys[-1], tops[-1])], (0, 1, 0))
    return part


def pilaster_rect(side, at, depth):
    ox, oy, edge, _ = WALL_SIDES[side]
    low, high = sorted((edge, edge + depth * (ox or oy)))
    return (low, high, at - PILASTER_HALF, at + PILASTER_HALF) if ox else (at - PILASTER_HALF, at + PILASTER_HALF, low, high)


def pilaster(hp, wear, name):
    """A wall fin on the second plinth step. Its wall side is hidden by the wall, which always reaches its top."""
    side, at = PILASTER_SITES[name]
    ox, oy, edge, hidden = WALL_SIDES[side]
    part = StructPart(name, hp, pivot=(edge, at, FLOOR) if ox else (at, edge, FLOOR))
    pts = rect_pts(pilaster_rect(side, at, PILASTER_DEPTH), FLOOR, pilaster_rect(side, at, PILASTER_DEPTH - PILASTER_BATTER), layout.pilaster_top(wear, name))
    part.box(pts, SLAB, drop=("B", hidden), ch=0.0, relief=0.3)
    return part


def rubble(hp, name, centre, size, yaw, region):
    """A fallen piece lying on the hall floor; the TEAM piece is a roof section with its sloped band."""
    part = StructPart(name, hp, pivot=(*centre, FLOOR))
    sx, sy, sz = size
    x, y = centre
    base = (x - sx / 2, x + sx / 2, y - sy / 2, y + sy / 2)
    if region == TEAM:
        top = (base[0] + 0.10, base[1] - 0.10, base[2] + 0.10, base[3] - 0.10)
        part.box(rect_pts(base, FLOOR, top, FLOOR + sz), SLAB, roles={key: (TEAM, True) for key in "KFLR"}, ch=0.0)
    else:
        part.box(box_pts(*base, FLOOR, FLOOR + sz), region, ch=0.015)
    part.rotate("Z", yaw, (x, y, FLOOR))
    return part


def stump(hp, wear):
    part = StructPart("rubble_stump", hp, pivot=(*STACK_CENTRE, FLOOR))
    cx, cy = STACK_CENTRE
    part.box(box_pts(cx - 0.13, cx + 0.13, cy - 0.13, cy + 0.13, FLOOR, FLOOR + 0.30), SLAB, ch=0.015, relief=0.3)
    return part


def rest_parts(hp, wear):
    parts = [footing(hp, wear), plinth(hp, wear), walls(hp, wear), wall_header(hp, wear), gate_frame(hp, wear)]
    parts += [door_leaf(hp, wear, name) for name in DOOR_LEAVES]
    parts += [crane_frame(hp, wear), runway(hp, wear), crane(hp, wear), stack(hp, wear)]
    parts += [roof(hp, wear, i) for i in range(len(LIDS))]
    parts += [roof_vent(hp, wear, i) for i in range(len(VENT_SITES))]
    parts += [pilaster(hp, wear, name) for name in PILASTER_SITES]
    parts += [side_stair(hp, wear)]
    if layout.STATE[wear].get("rubble"):
        parts += [rubble(hp, *entry) for entry in RUBBLE] + [stump(hp, wear)]
    return [part for part in parts if not layout.is_gone(wear, part.name)]


def build(hp, wear):
    parts = rest_parts(hp, wear)
    anchors = pose.assemble(parts, layout.STATE[wear], NODE_PARTS, PARENT, layout.axis_of)
    return parts, anchors
