"""Meridian yard geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns StructPart objects (bmesh in world space, +Y forward, tiles, z 0 at the slab underside) and the effect
anchors. A keep on a two-step plinth: slab walls, two roof halves with the TEAM band sloping in on every outer side, a lantern
and two jib cranes on the roofs, four corner bastions (a side block against the keep wall and a corner block beyond it) and two
TEAM banner panels beside a 0.72 wide gate with two door leaves that part sideways into the wall wings (node moves, rest geometry
around their pivot). Each crane is one node that turns about its mast axis. Wear 100/60/25/0 (0 = wreck) comes from yard_states.
Face dropping has one rule, structure_pose.resting. Face layers: region, team, part (harvester_geo).
"""

import yard_states as layout
import structure_kit as kit
import structure_pose as pose
from harvester_geo import GLASS, IRON, SLAB, TEAM, V, box_pts, rect_pts
from structure_kit import StructPart
from yard_states import (
    BANNER_PROUD, BANNER_SITES, BANNER_Z, BASTION_SITES, BASTION_TOP, CORBEL_BOTTOM, CORBEL_SITES, CORBEL_SIZE, CRANE_ARM, CRANE_BLOCK,
    CRANE_CABLE, CRANE_MAST, CRANE_MAST_TOP, CRANE_SITES, CRANE_TAIL, DOOR_GAP, DOOR_LAYER, DOOR_LEAVES, DOOR_SETBACK, DOOR_SINK, EAVE, FLANK_RUN, FLOOR, FRAME_PROUD, FRAME_WIDTH, GATE, GATE_TOP, JOINT_X, KEEP,
    LANTERN_BASE, LANTERN_CENTRE, LANTERN_TOP, LID_TOP, PLINTH_HALL, PLINTH_OUTSETS, PLINTH_RUN, VENT_GRILLE, VENT_GRILLE_PROUD, VENT_HEIGHT, VENT_SITES, VENT_SIZE,
    WALL_THICKNESS, WALL_TOP,
)

FOOTPRINT = (-1.5, 1.5, -1.5, 1.5)
LIDS = ((KEEP[0] - EAVE, JOINT_X), (JOINT_X, KEEP[1] + EAVE))
PARENT, ANCHOR_HOSTS, NODE_PARTS = layout.PARENT, layout.ANCHOR_HOSTS, layout.NODE_PARTS
node_transforms = pose.node_transforms
Y_AXIS = (0.0, 1.0, 0.0)
LANTERN_TAPER = 0.08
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


def wall_top_at(heights, y):
    """Height of the west wall top at y (it runs from station 5 on the north end to station 6 on the south end)."""
    (_, y_north), (_, y_south) = layout.STATIONS[5], layout.STATIONS[6]
    return heights[5] + (heights[6] - heights[5]) * (y_north - y) / (y_north - y_south)


def walls(hp, wear):
    part = StructPart("walls", hp, pivot=(0.0, 0.0, FLOOR))
    pairs = station_pairs()
    heights = layout.wall_heights(wear)
    caps = None if layout.is_gone(wear, "wall_header") else (min(heights[0], GATE_TOP), min(heights[-1], GATE_TOP))
    under_roof = {strip: 1.0 for strip in range(len(layout.LID_OF_STRIP)) if layout.covered(wear, strip)}
    kit.wall_chain(part, [p[0] for p in pairs], [p[1] for p in pairs], FLOOR, heights, cap_heights=caps, covered_tops=under_roof)
    if hp:
        kit.cast_windows(part, KEEP[2], 0.0)
    part.markers["smoke_hall"] = V(-0.40, 0.20, FLOOR + 0.25)
    part.markers["smoke_break"] = V(KEEP[0], 0.25, wall_top_at(heights, 0.25) + 0.03)
    return part


def wall_header(hp, wear):
    """The lintel over the gate in two halves at the roof joint, so each half's top is hidden exactly where its roof half sits."""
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
    run = FLANK_RUN
    return (a, b, KEEP[2], north), (a + (run if index == 0 else 0.0), b - (run if index == 1 else 0.0), KEEP[2] + run, north - run)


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


def lantern(hp, wear):
    cx, cy = LANTERN_CENTRE
    base, crown = LANTERN_BASE / 2, LANTERN_BASE / 2 - LANTERN_TAPER
    part = StructPart("lantern", hp, pivot=(cx, cy, LID_TOP))
    pts = rect_pts((cx - base, cx + base, cy - base, cy + base), LID_TOP, (cx - crown, cx + crown, cy - crown, cy + crown), LANTERN_TOP)
    faces = part.box(pts, SLAB, drop=pose.resting(layout.STATE[wear], "lantern", ("B",), "roof_1"), roles={"T": IRON}, ch=0.01)
    for key in "KFLR":
        if part.hp and key in faces and faces[key].is_valid:
            cells = part.split_grid(faces[key], [0, 0.2, 0.8, 1], [0, 0.35, 0.7, 1])
            part.recess([cells[(1, 1)]], 0.008, 0.0, GLASS)
    part.markers["anchor_lantern_dust"] = V(cx, cy, LANTERN_TOP)
    return part


def crane(hp, wear, name):
    """A mast on its bastion, a jib along X pointing outboard and a hook on a cable at its tip: one node turning about the mast axis."""
    (x, y), direction, _ = CRANE_SITES[name]
    part = StructPart(name, hp, pivot=(x, y, BASTION_TOP))
    half = CRANE_MAST / 2
    part.box(box_pts(x - half, x + half, y - half, y + half, BASTION_TOP, CRANE_MAST_TOP), SLAB, drop=("B", "T"), ch=0.0)
    length, width, height = CRANE_ARM
    reach = sorted((x - direction * CRANE_TAIL, x + direction * length))
    part.box(box_pts(*reach, y - width / 2, y + width / 2, CRANE_MAST_TOP, CRANE_MAST_TOP + height), IRON, drop=(), ch=0.0, bolts=0.05)
    hook_x, cable_bottom = x + direction * (length - 0.04), CRANE_MAST_TOP - CRANE_CABLE[1]
    block_bottom = cable_bottom - CRANE_BLOCK[1]
    for (size, _), low, high, drop in ((CRANE_CABLE, cable_bottom, CRANE_MAST_TOP, ("T", "B")), (CRANE_BLOCK, block_bottom, cable_bottom, ())):
        part.box(box_pts(hook_x - size / 2, hook_x + size / 2, y - size / 2, y + size / 2, low, high), IRON, drop=drop, ch=0.0)
    return part


def vent(part, x, y):
    width, depth = VENT_SIZE
    low, high = LID_TOP, LID_TOP + VENT_HEIGHT
    part.box(box_pts(x - width / 2, x + width / 2, y - depth / 2, y + depth / 2, low, high), SLAB, drop=("B", "T"), ch=0.0, relief=0.3)
    cap = 0.015
    part.box(box_pts(x - width / 2 - cap, x + width / 2 + cap, y - depth / 2 - cap, y + depth / 2 + cap, high, high + 0.02), IRON, drop=(), ch=0.0)
    grille = low + VENT_GRILLE
    part.box(box_pts(x - width / 2 + 0.02, x + width / 2 - 0.02, y - depth / 2 - VENT_GRILLE_PROUD, y - depth / 2, grille, grille + 0.03), IRON, drop=("F",), ch=0.0)


def vents(hp, wear, name):
    """Roof vents with a grille plate on the flat of one roof half."""
    _, sites = VENT_SITES[name]
    part = StructPart(name, hp, pivot=(*sites[0], LID_TOP))
    for x, y in sites:
        vent(part, x, y)
    return part


def corbel_rect(side, edge, centre):
    width, depth = CORBEL_SIZE
    if side == "N":
        return centre - width / 2, centre + width / 2, edge, edge + depth
    low, high = (edge, edge + depth) if side == "E" else (edge - depth, edge)
    return low, high, centre - width / 2, centre + width / 2


def corbels(hp, wear):
    """Brackets under the roof eave on the east, west and north walls."""
    part = StructPart("corbels", hp, pivot=(0.0, 0.0, CORBEL_BOTTOM))
    for side, (edge, wall_face, centres) in CORBEL_SITES.items():
        for centre in centres:
            part.box(box_pts(*corbel_rect(side, edge, centre), CORBEL_BOTTOM, WALL_TOP), SLAB, drop=(wall_face, "T"), ch=0.0)
    return part


def corner_boxes(sx, sy):
    """The side block and the corner block of a bastion as (x range, y range, dropped faces), dropped faces being contacts."""
    x_range = sorted((sx * KEEP[1], sx * PLINTH_HALL[1]))
    wall_face = "L" if sx > 0 else "R"
    corner_edge = sy * (PLINTH_HALL[3] if sy > 0 else -PLINTH_HALL[2])
    lean = layout.lean_range(sy)
    side = (x_range, lean, ("B", wall_face, "F" if sy > 0 else "K"))
    corner = (x_range, sorted((sy * KEEP[3], corner_edge)), ("B", "K" if sy > 0 else "F"))
    return side, corner


def bastion(hp, wear, name):
    sx, sy = BASTION_SITES[name]
    top = layout.bastion_top(wear, name)
    part = StructPart(name, hp, pivot=(sx * (KEEP[1] + PLINTH_HALL[1]) / 2, sy * KEEP[3], FLOOR))
    for (x0, x1), (y0, y1), drop in corner_boxes(sx, sy):
        part.box(box_pts(x0, x1, y0, y1, FLOOR, top), SLAB, drop=drop, roles={"T": IRON}, ch=0.0, relief=0.3)
    return part


def banner(hp, wear, name):
    """A TEAM panel hung on the south wall wing; its back is the wall."""
    x0, x1 = BANNER_SITES[name]
    part = StructPart(name, hp, pivot=((x0 + x1) / 2, KEEP[2], BANNER_Z[0]))
    faces = part.box(box_pts(x0, x1, KEEP[2] - BANNER_PROUD, KEEP[2], *BANNER_Z), SLAB, drop=("F",), roles={"K": (TEAM, True)}, ch=0.0)
    if part.hp and faces["K"].is_valid:
        part.bolt_ring(faces["K"], 0.12, inset=0.03)
    return part


def gate_frame(hp, wear):
    ruined = layout.STATE[wear].get("frame_top")
    part = kit.gate_frame(hp, KEEP[2], GATE, FLOOR, GATE_TOP, width=FRAME_WIDTH, proud=FRAME_PROUD, jamb_top=ruined, team=False)
    part.markers["anchor_spawn"] = V(0.0, KEEP[2] - 0.40, kit.DECK_HEIGHT)
    return part


def door_leaf(hp, wear, name):
    """One door leaf in its layer inside the wall thickness. It reaches into the wall reveal and sinks below the threshold."""
    x0, x1, layer = DOOR_LEAVES[name]
    y0 = KEEP[2] + DOOR_SETBACK + layer * (DOOR_LAYER + DOOR_GAP)
    z0 = FLOOR - DOOR_SINK
    part = StructPart(name, hp, pivot=((x0 + x1) / 2, y0 + DOOR_LAYER / 2, (z0 + GATE_TOP) / 2))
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
    cx, cy = STUMP_CENTRE
    part.box(box_pts(cx - STUMP_HALF, cx + STUMP_HALF, cy - STUMP_HALF, cy + STUMP_HALF, FLOOR, FLOOR + STUMP_TOP), SLAB, ch=0.015, relief=0.3)
    return part


def rest_parts(hp, wear):
    parts = [footing(hp, wear), plinth(hp, wear), walls(hp, wear), wall_header(hp, wear), gate_frame(hp, wear)]
    parts += [door_leaf(hp, wear, name) for name in DOOR_LEAVES]
    parts += [roof(hp, wear, i) for i in range(len(LIDS))]
    parts += [lantern(hp, wear), corbels(hp, wear)] + [crane(hp, wear, name) for name in CRANE_SITES] + [vents(hp, wear, name) for name in VENT_SITES]
    parts += [bastion(hp, wear, name) for name in BASTION_SITES] + [banner(hp, wear, name) for name in BANNER_SITES]
    if layout.STATE[wear].get("rubble"):
        parts += [rubble(hp, *entry) for entry in RUBBLE] + [stump(hp, wear)]
    return [part for part in parts if not layout.is_gone(wear, part.name)]


def build(hp, wear):
    parts = rest_parts(hp, wear)
    anchors = pose.assemble(parts, layout.STATE[wear], NODE_PARTS, PARENT, axis_of)
    return parts, anchors
