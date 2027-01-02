"""Meridian barracks geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns StructPart objects (bmesh in world space, +Y forward, tiles, z 0 at the slab underside) and the effect
anchors. A blockhouse on a two-step plinth: slab walls, two roof halves with the TEAM band sloping in on every outer side and
three raised ribs, a deep canopy on two piers over the south entry, a chimney with guy anchors on the east half, wall fins and
window slits. The entry is 0.60 wide and 0.94 clear for the shipped infantry; its two door leaves part sideways into the wall
wings (node moves, rest geometry around their pivot). Wear 100/60/25/0 (0 = wreck) comes from barracks_states: ribs and fins
disappear, the west roof half is gone at wear 25, the wreck keeps low wall stubs, pier stubs and fallen pieces. Face dropping has
one rule, structure_pose.resting. Face layers: region, team, part (harvester_geo).
"""

import barracks_states as layout
import structure_kit as kit
import structure_pose as pose
from barracks_states import (
    CANOPY, CANOPY_Z, DOOR_LAYER, DOOR_LEAVES, DOOR_GAP, DOOR_SETBACK, DOOR_SINK, EAVE, FLANK_RUN, FLOOR, FRAME_PROUD, FRAME_WIDTH, GATE,
    GATE_TOP, GUY_SITES, HALL, JOINT_X, LID_TOP, PIER_SITES, PIER_Y, PLINTH_OUTSETS, PLINTH_RUN, RIB_HALF, RIB_HEIGHT, RIB_SITES, RIB_Y,
    STACK_CENTRE, STACK_SIZE, STACK_TOP, WALL_THICKNESS, WALL_TOP,
)
from factory_geo import expanded_cover
from harvester_geo import GLASS, IRON, SLAB, TEAM, V, box_pts, rect_pts
from structure_kit import StructPart

FOOTPRINT = (-1.0, 1.0, -1.0, 1.0)
LIDS = ((HALL[0] - EAVE, JOINT_X), (JOINT_X, HALL[1] + EAVE))
PARENT, ANCHOR_HOSTS, NODE_PARTS = layout.PARENT, layout.ANCHOR_HOSTS, layout.NODE_PARTS
node_transforms = pose.node_transforms
Y_AXIS = (0.0, 1.0, 0.0)
PILASTER_HALF, PILASTER_DEPTH, PILASTER_BATTER = 0.07, 0.05, 0.015
WALL_SIDES = {"N": (0, 1, HALL[3], "K"), "E": (1, 0, HALL[1], "L"), "W": (-1, 0, HALL[0], "R")}
WINDOW_STRIPS = (1, 2, 3, 4)
WINDOW_U, WINDOW_V = (0.14, 0.30, 0.44, 0.56, 0.70, 0.86), (0.60, 0.74)
SMOKE_BREAK_Y = 0.25
RUBBLE = (
    ("rubble_0", (0.10, 0.38), (0.28, 0.22, 0.14), 18.0, SLAB),
    ("rubble_1", (-0.30, 0.05), (0.36, 0.26, 0.08), 24.0, TEAM),
    ("rubble_2", (0.30, -0.02), (0.46, 0.07, 0.07), 20.0, IRON),
)
STUMP_CENTRE, STUMP_HALF, STUMP_TOP = (0.42, 0.42), 0.10, 0.30


def axis_of(name):
    return Y_AXIS


def is_designed_finding(wear, parts, finding):
    return False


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


def wall_top_at(heights, y):
    """Height of the west wall top at y (it runs from station 5 on the north end to station 6 on the south end)."""
    (_, y_north), (_, y_south) = layout.STATIONS[5], layout.STATIONS[6]
    return heights[5] + (heights[6] - heights[5]) * (y_north - y) / (y_north - y_south)


def walls(hp, wear):
    part = StructPart("walls", hp, pivot=(0.0, 0.12, FLOOR))
    pairs = station_pairs()
    heights = layout.wall_heights(wear)
    caps = None if layout.is_gone(wear, "wall_header") else (min(heights[0], GATE_TOP), min(heights[-1], GATE_TOP))
    outer, inner, spans = kit.chamfer_corners([p[0] for p in pairs], [p[1] for p in pairs], kit.CORNER_CHAMFER)
    stretched = [heights[station] for station, (first, last) in enumerate(spans) for _ in range(first, last + 1)]
    under_roof = {i for i in range(len(layout.LID_OF_STRIP)) if layout.covered(wear, i)}
    kit.wall_chain(part, outer, inner, FLOOR, stretched, cap_heights=caps, covered_tops=expanded_cover(under_roof, spans))
    if hp:
        windows(part)
    part.markers["smoke_hall"] = V(-0.40, 0.20, FLOOR + 0.25)
    part.markers["smoke_break"] = V(HALL[0], SMOKE_BREAK_Y, wall_top_at(heights, SMOKE_BREAK_Y) + 0.03)
    return part


def windows(part):
    """Cast joints on every long outer wall face, with three window slits in the upper third of the side and north walls."""
    for face in list(part.bm.faces):
        if not face.is_valid or face.calc_area() < 0.25 or abs(face.normal.z) > 0.1:
            continue
        centre = face.calc_center_median()
        if centre.y < HALL[2] + 0.1 or face.normal.dot(V(centre.x, centre.y - 0.18, 0.0)) <= 0:
            part.panelize(face, 0.36)
            continue
        cells = part.split_grid(face, [0.0, *WINDOW_U, 1.0], [0.0, *WINDOW_V, 1.0])
        slits = [cells[(i, 1)] for i in (1, 3, 5)]
        part.recess(slits, 0.015, 0.0, GLASS)
        for cell in cells.values():
            if cell.is_valid and cell not in slits:
                part.panelize(cell, 0.36)


def wall_header(hp, wear):
    """The lintel over the gate in two halves at the roof joint, so each half's top is hidden exactly where its roof half sits."""
    state, heights = layout.STATE[wear], layout.wall_heights(wear)
    part = StructPart("wall_header", hp, pivot=(0.0, HALL[2] + WALL_THICKNESS / 2, GATE_TOP))
    y0, y1 = HALL[2], HALL[2] + WALL_THICKNESS
    west_end = ("L",) if heights[-1] == WALL_TOP else ()
    east_end = ("R",) if heights[0] == WALL_TOP else ()
    halves = ((GATE[0], JOINT_X, "roof_0", west_end + ("R",)), (JOINT_X, GATE[1], "roof_1", east_end + ("L",)))
    for x0, x1, roof_name, ends in halves:
        drop = ("B",) + ends + pose.resting(state, "wall_header", ("T",), roof_name)
        part.box(box_pts(x0, x1, y0, y1, GATE_TOP, WALL_TOP), SLAB, drop=drop, ch=0.0, relief=0.36)
    return part


def lid_rects(index):
    """Bottom and top rectangles of a roof half: the outer sides slope in as the TEAM band, the joint stays vertical."""
    a, b = LIDS[index]
    north = HALL[3] + EAVE
    return (a, b, HALL[2], north), (a + (FLANK_RUN if index == 0 else 0.0), b - (FLANK_RUN if index == 1 else 0.0), HALL[2] + FLANK_RUN, north - FLANK_RUN)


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


def roof(hp, wear, index):
    state, name = layout.STATE[wear], f"roof_{index}"
    bottom, top = lid_rects(index)
    part = StructPart(name, hp, pivot=(JOINT_X, top[2], WALL_TOP))
    other = f"roof_{1 - index}"
    joint = "R" if index == 0 else "L"
    outer = "L" if index == 0 else "R"
    team = {key: (TEAM, True) for key in ("K", "F", outer)}
    drop = pose.resting(state, name, (joint,), other)
    lid_details(part, part.box(rect_pts(bottom, WALL_TOP, top, LID_TOP), SLAB, drop=drop, roles=team, ch=0.0))
    if index == 1:
        part.markers["smoke_roof"] = V(0.40, 0.16, LID_TOP)
    return part


def rib(hp, wear, name):
    x, host = RIB_SITES[name]
    part = StructPart(name, hp, pivot=(x, RIB_Y[0], LID_TOP))
    drop = pose.resting(layout.STATE[wear], name, ("B",), host)
    part.box(box_pts(x - RIB_HALF, x + RIB_HALF, RIB_Y[0], RIB_Y[1], LID_TOP, LID_TOP + RIB_HEIGHT), SLAB, drop=drop, ch=0.0, bolts=0.1)
    return part


def stack(hp, wear):
    state = layout.STATE[wear]
    top = state.get("stack_top")
    return kit.stub_stack(hp, STACK_CENTRE, LID_TOP, STACK_SIZE, top or STACK_TOP, cap=not top, base_drop=pose.resting(state, "stack", ("B",), "roof_1"))


def guy_anchors(hp, wear):
    return kit.guy_anchors(hp, GUY_SITES, LID_TOP)


def gate_frame(hp, wear):
    ruined = layout.STATE[wear].get("frame_top")
    part = kit.gate_frame(hp, HALL[2], GATE, FLOOR, GATE_TOP, width=FRAME_WIDTH, proud=FRAME_PROUD, jamb_top=ruined, team=ruined is None)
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


def pier(hp, wear, name):
    x0, x1 = PIER_SITES[name]
    top = layout.pier_top(wear, name)
    part = StructPart(name, hp, pivot=((x0 + x1) / 2, (PIER_Y[0] + PIER_Y[1]) / 2, kit.DECK_HEIGHT))
    drop = ("B",) + pose.resting(layout.STATE[wear], name, ("T",), "canopy")
    part.box(box_pts(x0, x1, *PIER_Y, kit.DECK_HEIGHT, top), SLAB, drop=drop, ch=0.0, relief=0.3)
    return part


def canopy(hp, wear):
    x0, x1, y0, y1 = CANOPY
    part = StructPart("canopy", hp, pivot=(0.0, y1, CANOPY_Z[0]))
    faces = part.box(box_pts(x0, x1, y0, y1, *CANOPY_Z), SLAB, drop=(), roles={"K": (TEAM, True)}, ch=0.0)
    if part.hp:
        for key, face in faces.items():
            if face.is_valid and face[part.team] > 0.5:
                part.bolt_ring(face, 0.12, inset=0.02)
    return part


def pilaster_rect(side, at, depth):
    ox, oy, edge, _ = WALL_SIDES[side]
    low, high = sorted((edge, edge + depth * (ox or oy)))
    return (low, high, at - PILASTER_HALF, at + PILASTER_HALF) if ox else (at - PILASTER_HALF, at + PILASTER_HALF, low, high)


def pilaster(hp, wear, name):
    """A wall fin on the second plinth step. Its wall side is hidden by the wall, which always reaches its top."""
    side, at = layout.PILASTER_SITES[name]
    ox, _, edge, hidden = WALL_SIDES[side]
    part = StructPart(name, hp, pivot=(edge, at, FLOOR) if ox else (at, edge, FLOOR))
    pts = rect_pts(pilaster_rect(side, at, PILASTER_DEPTH), FLOOR, pilaster_rect(side, at, PILASTER_DEPTH - PILASTER_BATTER), layout.pilaster_top(wear, name))
    part.box(pts, SLAB, drop=("B", hidden), ch=0.0, relief=0.3)
    return part


def rubble(hp, name, centre, size, yaw, region):
    """A fallen piece lying on the hall floor; the TEAM piece is a roof half with its sloped band."""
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
    part = StructPart("rubble_stump", hp, pivot=(*STUMP_CENTRE, FLOOR))
    cx, cy = STUMP_CENTRE
    part.box(box_pts(cx - STUMP_HALF, cx + STUMP_HALF, cy - STUMP_HALF, cy + STUMP_HALF, FLOOR, FLOOR + STUMP_TOP), SLAB, ch=0.015, relief=0.3)
    return part


def rest_parts(hp, wear):
    parts = [footing(hp, wear), plinth(hp, wear), walls(hp, wear), wall_header(hp, wear), gate_frame(hp, wear)]
    parts += [door_leaf(hp, wear, name) for name in DOOR_LEAVES]
    parts += [roof(hp, wear, i) for i in range(len(LIDS))]
    parts += [rib(hp, wear, name) for name in RIB_SITES]
    parts += [stack(hp, wear), guy_anchors(hp, wear), canopy(hp, wear)]
    parts += [pier(hp, wear, name) for name in PIER_SITES]
    parts += [pilaster(hp, wear, name) for name in layout.PILASTER_SITES]
    if layout.STATE[wear].get("rubble"):
        parts += [rubble(hp, *entry) for entry in RUBBLE] + [stump(hp, wear)]
    return [part for part in parts if not layout.is_gone(wear, part.name)]


def build(hp, wear):
    parts = rest_parts(hp, wear)
    anchors = pose.assemble(parts, layout.STATE[wear], NODE_PARTS, PARENT, axis_of)
    return parts, anchors
