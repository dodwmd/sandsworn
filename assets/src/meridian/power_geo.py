"""Meridian power plant geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns StructPart objects (bmesh in world space, +Y forward, tiles, z 0 at the slab underside) and the effect
anchors. A low turbine hall on a two-step plinth: slab walls around a 0.38 wide service door (one closed leaf inside the wall
thickness), two roof halves with the TEAM band sloping in on every outer side, a turbine housing lying along Y on a bed on the
west half, a banded double stack on the east (leeward) half with guy anchors, louvre vents, eave corbels, a coolant duct on the east
plinth margin, a transformer on the west margin and two banks of battery cabinets against the north wall (power_equipment). Nothing moves. Wear 100/60/25/0 (0 = wreck) comes from power_states.
Face dropping has one rule, structure_pose.resting. Face layers: region, team, part (harvester_geo).
"""

import power_equipment as equipment
import power_states as layout
import structure_kit as kit
import structure_pose as pose
import structure_round as rounds
from harvester_geo import IRON, SLAB, TEAM, V, box_pts, rect_pts
from power_states import (
    CABINET_SITES, DOOR_LAYER, DOOR_REACH, DOOR_SETBACK, DOOR_SINK, EAVE, FLANK_RUN, FLOOR, FRAME_PROUD, FRAME_WIDTH, GATE, GATE_TOP,
    JOINT_X, KEEP, LID_TOP, PLINTH_HALL, PLINTH_OUTSETS, PLINTH_RUN, STACK_BASE_RADIUS, STACK_SHAFT_RADIUS, STACK_SITES, WALL_THICKNESS,
    WALL_TOP,
)
from structure_kit import StructPart

FOOTPRINT = (-1.0, 1.0, -1.0, 1.0)
LIDS = ((KEEP[0] - EAVE, JOINT_X), (JOINT_X, KEEP[1] + EAVE))
PARENT, ANCHOR_HOSTS, NODE_PARTS = layout.PARENT, layout.ANCHOR_HOSTS, ()
node_transforms = pose.node_transforms
Z_AXIS = (0.0, 0.0, 1.0)
WALL_FACE = {"E": "L", "W": "R", "N": "K"}
STUMP_CENTRE, STUMP_HEIGHT = (0.22, 0.22), 0.26
RUBBLE = (
    ("rubble_0", (-0.20, 0.28), (0.26, 0.20, 0.12), 18.0, SLAB),
    ("rubble_1", (-0.22, -0.10), (0.36, 0.26, 0.08), 24.0, TEAM),
    ("rubble_2", (0.20, -0.12), (0.34, 0.07, 0.07), 20.0, IRON),
)


def axis_of(name):
    return Z_AXIS


def is_designed_finding(wear, parts, finding):
    return False


def station_pairs():
    """(outer, inner) plan points of every wall station; inner is the outer pulled in by the wall thickness."""
    x0, x1, y0, y1 = KEEP
    pairs = []
    for x, y in layout.STATIONS:
        ix = x - WALL_THICKNESS if x == x1 else x + WALL_THICKNESS if x == x0 else x
        iy = y - WALL_THICKNESS if y == y1 else y + WALL_THICKNESS if y == y0 else y
        pairs.append(((x, y), (ix, iy)))
    return pairs


def footing(hp, wear):
    return kit.footing_course(hp, FOOTPRINT, kit.outset_rect(PLINTH_HALL, PLINTH_OUTSETS[0]))


def plinth(hp, wear):
    rise = (FLOOR - kit.DECK_HEIGHT) / len(PLINTH_OUTSETS)
    return kit.plinth_steps(hp, PLINTH_HALL, GATE, 0.0, rises=(rise,) * len(PLINTH_OUTSETS), outsets=PLINTH_OUTSETS, run=PLINTH_RUN)


def walls(hp, wear):
    part = StructPart("walls", hp, pivot=(0.0, 0.0, FLOOR))
    pairs = station_pairs()
    heights = layout.wall_heights(wear)
    caps = None if layout.is_gone(wear, "wall_header") else (min(heights[0], GATE_TOP), min(heights[-1], GATE_TOP))
    under_roof = {strip: 1.0 for strip in range(len(layout.LID_OF_STRIP)) if layout.covered(wear, strip)}
    kit.wall_chain(part, [p[0] for p in pairs], [p[1] for p in pairs], FLOOR, heights, cap_heights=caps, covered_tops=under_roof)
    if hp:
        kit.cast_windows(part, KEEP[2], 0.0)
    part.markers["smoke_hall"] = V(-0.30, 0.10, FLOOR + 0.20)
    part.markers["smoke_break"] = V(KEEP[0], 0.20, heights[5] + 0.03)
    return part


def wall_header(hp, wear):
    """The lintel over the door in two halves at the roof joint, so each half's top is hidden exactly where its roof half sits."""
    state, heights = layout.STATE[wear], layout.wall_heights(wear)
    part = StructPart("wall_header", hp, pivot=(0.0, KEEP[2] + WALL_THICKNESS / 2, GATE_TOP))
    y0, y1 = KEEP[2], KEEP[2] + WALL_THICKNESS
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
    north = KEEP[3] + EAVE
    return (a, b, KEEP[2], north), (a + (FLANK_RUN if index == 0 else 0.0), b - (FLANK_RUN if index == 1 else 0.0), KEEP[2] + FLANK_RUN, north - FLANK_RUN)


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
    joint, outer = ("R", "L") if index == 0 else ("L", "R")
    team = {key: (TEAM, True) for key in ("K", "F", outer)}
    drop = pose.resting(state, name, (joint,), f"roof_{1 - index}")
    lid_details(part, part.box(rect_pts(bottom, WALL_TOP, top, LID_TOP), SLAB, drop=drop, roles=team, ch=0.0))
    if index == 1:
        part.markers["smoke_roof"] = V(0.30, 0.0, LID_TOP)
    return part


def corbel_rect(side, centre):
    width, depth = layout.CORBEL_SIZE
    if side == "N":
        return centre - width / 2, centre + width / 2, KEEP[3], KEEP[3] + depth
    edge = KEEP[1] if side == "E" else KEEP[0]
    low, high = (edge, edge + depth) if side == "E" else (edge - depth, edge)
    return low, high, centre - width / 2, centre + width / 2


def corbels(hp, wear, name):
    """Brackets under the eave of one roof half, on the east or west and north wall faces beneath it (the roof has no south eave)."""
    part = StructPart(name, hp, pivot=(0.0, 0.0, layout.CORBEL_BOTTOM))
    for side, centres in layout.CORBEL_SITES[name].items():
        for centre in centres:
            part.box(box_pts(*corbel_rect(side, centre), layout.CORBEL_BOTTOM, WALL_TOP), SLAB, drop=(WALL_FACE[side], "T"), ch=0.0)
    return part


def gate_frame(hp, wear):
    ruined = layout.STATE[wear].get("frame_top")
    return kit.gate_frame(hp, KEEP[2], GATE, FLOOR, GATE_TOP, width=FRAME_WIDTH, proud=FRAME_PROUD, jamb_top=ruined, team=False)


def door(hp, wear):
    """The closed leaf in the middle of the wall thickness; its ends reach into the reveal and it sinks below the threshold."""
    y0 = KEEP[2] + DOOR_SETBACK
    z0 = FLOOR - DOOR_SINK
    x0, x1 = GATE[0] - DOOR_REACH, GATE[1] + DOOR_REACH
    part = StructPart("door", hp, pivot=((x0 + x1) / 2, y0 + DOOR_LAYER / 2, (z0 + GATE_TOP) / 2))
    faces = part.box(box_pts(x0, x1, y0, y0 + DOOR_LAYER, z0, GATE_TOP), IRON, drop=(), ch=0.0, bolts=0.12)
    if part.hp and faces["K"].is_valid:
        cells = part.split_grid(faces["K"], [0, 0.1, 0.9, 1], [0, 0.06, 0.94, 1])
        part.recess([cells[(1, 1)]], 0.006, 0.002)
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
    rounds.tier(part, STUMP_CENTRE, FLOOR, FLOOR + STUMP_HEIGHT, (STACK_BASE_RADIUS, STACK_SHAFT_RADIUS), SLAB, drop="S")
    return part


def rest_parts(hp, wear):
    shell = [footing(hp, wear), plinth(hp, wear), walls(hp, wear), wall_header(hp, wear), gate_frame(hp, wear), door(hp, wear)]
    shell += [roof(hp, wear, i) for i in range(len(LIDS))] + [corbels(hp, wear, name) for name in layout.CORBEL_SITES]
    fittings = [equipment.turbine(hp, wear), equipment.vents(hp, wear), equipment.guy_anchors(hp, wear), equipment.pipes(hp, wear), equipment.transformer(hp, wear)]
    fittings += [equipment.stack(hp, wear, name) for name in STACK_SITES] + [equipment.cabinets(hp, wear, name) for name in CABINET_SITES]
    parts = shell + fittings
    if layout.STATE[wear].get("rubble"):
        parts += [rubble(hp, *entry) for entry in RUBBLE] + [stump(hp, wear)]
    return [part for part in parts if not layout.is_gone(wear, part.name)]


def build(hp, wear):
    parts = rest_parts(hp, wear)
    anchors = pose.assemble(parts, layout.STATE[wear], NODE_PARTS, PARENT, axis_of)
    return parts, anchors
