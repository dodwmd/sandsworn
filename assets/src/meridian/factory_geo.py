"""Meridian factory geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns StructPart objects (bmesh in world space, +Y forward, tiles, z 0 at the slab underside) and the
effect anchors. The lifting-bay gate faces south (-Y), the chimney stands on the east roof section, a bridge crane runs on two
runway beams over the middle roof section. Wear 100/60/25/0 (0 = wreck) comes from factory_states: roof sections shift or
hinge, wall tops fall, fallen pieces appear. Children (vents, crane, chimney) ride their parent's pose; the gate door and
the crane animate, so their meshes stay at rest around their pivot and their damage is the node transform.
Face dropping has one rule, structure_pose.resting: a moved part keeps every face, a face is dropped only while the part and
every other part that hides it are settled. Face layers: region, team, part (harvester_geo).
"""

import factory_states as layout
import structure_kit as kit
import structure_pose as pose
from factory_states import FLOOR, GATE, GATE_TOP, HALL, LID_TOP, WALL_THICKNESS, WALL_TOP
from harvester_geo import IRON, SLAB, TEAM, V, box_pts, rect_pts
from structure_kit import StructPart

FOOTPRINT = (-1.5, 1.5, -1.0, 1.0)
PLINTH_OUTSETS = (0.18, 0.08)
LIDS = ((HALL[0], GATE[0]), GATE, (GATE[1], HALL[1]))
X_AXIS, Y_AXIS = (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)
PARENT, ANCHOR_HOSTS, NODE_PARTS = layout.PARENT, layout.ANCHOR_HOSTS, layout.NODE_PARTS
node_transforms = pose.node_transforms
DOOR_SPILL, DOOR_SINK = 0.03, 0.04
BEAM_YS, BEAM_Z, BEAM_HALF = (-0.14, 0.34), (1.40, 1.47), 0.04
POST_X, POST_HALF = 0.50, 0.035
CRANE_X, CRANE_Y = -0.34, 0.10
BRIDGE_Z, BRIDGE_HALF = (1.34, 1.43), 0.07
ARM_TIP, HOOK_Y, HOOK_Z, CABLE_HALF = -0.76, -0.66, (0.98, 1.08), 0.012
STACK_CENTRE, STACK_SIZE, STACK_TOP = (0.78, 0.18), 0.28, 1.50
VENT_SITES = ((-0.79, -0.10), (-0.79, 0.30))
PILASTER_HALF, PILASTER_DEPTH, PILASTER_BATTER = 0.07, 0.08, 0.03
PILASTER_SITES = {
    "pilaster_S0": ("S", -0.86), "pilaster_S1": ("S", 0.86), "pilaster_N0": ("N", -0.90), "pilaster_N1": ("N", 0.0),
    "pilaster_N2": ("N", 0.90), "pilaster_E": ("E", 0.10), "pilaster_W": ("W", 0.10),
}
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
    return kit.plinth_steps(hp, HALL, GATE, WALL_THICKNESS, outsets=PLINTH_OUTSETS, run=0.30)


def covered_strips(wear, heights):
    """Wall strips whose top is hidden under a roof section that is settled, while the wall still reaches it."""
    state = layout.STATE[wear]
    return {
        i for i, lid in enumerate(layout.LID_OF_STRIP)
        if pose.is_settled(state, f"roof_{lid}") and heights[i] == WALL_TOP and heights[i + 1] == WALL_TOP
    }


def expanded_cover(covered, spans):
    """Cover on the chamfered runs: each strip's straight run, and a corner cut when both strips around it are covered."""
    out = {spans[i][1]: 1.0 for i in covered}
    for k, (first, last) in enumerate(spans):
        if first != last and k - 1 in covered and k in covered:
            out[first] = 1.0
    return out


def walls(hp, wear):
    part = StructPart("walls", hp, pivot=(0.0, 0.12, FLOOR))
    pairs = station_pairs()
    heights = layout.wall_heights(wear)
    caps = None if layout.is_gone(wear, "wall_header") else (min(heights[0], GATE_TOP), min(heights[-1], GATE_TOP))
    outer, inner, spans = kit.chamfer_corners([p[0] for p in pairs], [p[1] for p in pairs], kit.CORNER_CHAMFER)
    stretched = [h for h, (first, last) in zip(heights, spans) for _ in range(last - first + 1)]
    covered = expanded_cover(covered_strips(wear, heights), spans)
    kit.wall_chain(part, outer, inner, FLOOR, stretched, cap_heights=caps, covered_tops=covered, relief=0.36)
    part.markers["smoke_hall"] = V(0.0, 0.18, FLOOR + 0.2)
    part.markers["smoke_break"] = V(-0.85, 0.10, FLOOR + 0.2)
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
    run = layout.FLANK_RUN
    bottom = (a, b, HALL[2], HALL[3])
    return bottom, (a + (run if index == 0 else 0.0), b - (run if index == 2 else 0.0), HALL[2] + run, HALL[3] - run)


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
    part = StructPart(name, hp, pivot=((bottom[0] + bottom[1]) / 2, top[2], LID_TOP))
    drop = pose.resting(state, name, ("L",), f"roof_{index - 1}") if index > 0 else ()
    drop += pose.resting(state, name, ("R",), f"roof_{index + 1}") if index < len(LIDS) - 1 else ()
    team = {key: (TEAM, True) for key in "KFLR"}
    lid_details(part, part.box(rect_pts(bottom, WALL_TOP, top, LID_TOP), SLAB, drop=drop, roles=team, ch=0.0))
    if index == 1:
        part.markers["smoke_roof"] = V(-0.40, CRANE_Y, LID_TOP)
    return part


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
    part = kit.gate_frame(hp, HALL[2], GATE, FLOOR, GATE_TOP, width=0.12, proud=0.07, jamb_top=layout.STATE[wear].get("frame_top"))
    part.markers["anchor_spawn"] = V(0.0, HALL[2] - 0.38, kit.DECK_HEIGHT)
    return part


def gate_door(hp, wear):
    """A slab that rises into the header pocket. It reaches into the reveals and sinks below the threshold: no contact face."""
    y0 = HALL[2] + kit.DOOR_SETBACK
    z0 = FLOOR - DOOR_SINK
    part = StructPart("gate_door", hp, pivot=(0.0, y0 + 0.025, (z0 + GATE_TOP) / 2))
    faces = part.box(box_pts(GATE[0] - DOOR_SPILL, GATE[1] + DOOR_SPILL, y0, y0 + 0.05, z0, GATE_TOP), IRON, drop=(), ch=0.0, bolts=0.12)
    if part.hp and faces["K"].is_valid:
        cells = part.split_grid(faces["K"], [0, 0.08, 0.92, 1], [0, 0.1, 0.9, 1])
        part.recess([cells[(1, 1)]], 0.006, 0.002)
    return part


def frustum(centre, lower, upper, z0, z1):
    cx, cy = centre
    return rect_pts((cx - lower / 2, cx + lower / 2, cy - lower / 2, cy + lower / 2), z0, (cx - upper / 2, cx + upper / 2, cy - upper / 2, cy + upper / 2), z1)


def stack(hp, wear):
    """Square base block, tapering shaft and a lipped cap, standing on the east roof section."""
    state = layout.STATE[wear]
    top = state.get("stack_top")
    shaft_top = top or STACK_TOP
    part = StructPart("stack", hp, pivot=(*STACK_CENTRE, LID_TOP))
    standing = pose.resting(state, "stack", ("B",))
    block_top, taper_top = LID_TOP + 0.12, shaft_top - (0.0 if top else 0.04)
    part.box(frustum(STACK_CENTRE, STACK_SIZE, STACK_SIZE, LID_TOP, block_top), SLAB, drop=standing, ch=0.02, relief=0.3)
    part.box(frustum(STACK_CENTRE, STACK_SIZE * 0.82, STACK_SIZE * 0.82 - 0.04, block_top, taper_top), SLAB, drop=standing, ch=0.015, relief=0.3)
    if not top:
        part.box(frustum(STACK_CENTRE, STACK_SIZE * 0.82 - 0.04, STACK_SIZE * 0.82 - 0.04, taper_top, shaft_top), IRON, drop=standing, ch=0.01)
    part.markers["anchor_stack_dust"] = V(*STACK_CENTRE, shaft_top)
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
    part.box(frustum(STACK_CENTRE, 0.26, 0.20, FLOOR, FLOOR + 0.30), SLAB, ch=0.015, relief=0.3)
    return part


def axis_of(name):
    return X_AXIS if name.startswith("roof_") else Y_AXIS


def rest_parts(hp, wear):
    parts = [footing(hp, wear), plinth(hp, wear), walls(hp, wear), wall_header(hp, wear), gate_frame(hp, wear), gate_door(hp, wear)]
    parts += [crane_frame(hp, wear), runway(hp, wear), crane(hp, wear), stack(hp, wear)]
    parts += [roof(hp, wear, i) for i in range(len(LIDS))]
    parts += [roof_vent(hp, wear, i) for i in range(len(VENT_SITES))]
    parts += [pilaster(hp, wear, name) for name in PILASTER_SITES]
    if layout.STATE[wear].get("rubble"):
        parts += [rubble(hp, *entry) for entry in RUBBLE] + [stump(hp, wear)]
    return [part for part in parts if not layout.is_gone(wear, part.name)]


def build(hp, wear):
    parts = rest_parts(hp, wear)
    anchors = pose.assemble(parts, layout.STATE[wear], NODE_PARTS, PARENT, axis_of)
    return parts, anchors
