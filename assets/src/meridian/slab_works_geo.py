"""Meridian slab-works geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns StructPart objects (bmesh, world space, +Y forward, tiles, z 0 at the slab underside) and the
effect anchors. The gate bay faces south, the stub stack stands on the east end. Wear 100/60/25/0 (0 = wreck) comes from
slab_works_states: parts hinge about their own pivot, parts drop, wall tops fall. A child part (door, gantry carriage,
roof vents) rides on its parent's transform. Face layers: region, team, part (harvester_geo); every finished part is
rebuilt in canonical element order by Part.finish.
"""

from mathutils import Matrix, Vector

import slab_works_states as states
import structure_kit as kit
from harvester_geo import GLASS, IRON, SCORCH, SLAB, TEAM, V, box_pts, rect_pts
from structure_kit import StructPart

FOOTPRINT = (-1.5, 1.5, -1.0, 1.0)
HALL = (-1.08, 1.08, -0.40, 0.64)
WALL_THICKNESS = 0.14
GATE = (-0.55, 0.35)
GATE_TOP = 0.68
PLINTH_OUTSETS = (0.18, 0.08)
FLOOR = 0.30
WALL_TOP = 1.00
BAND_DEPTH, BAND_RISE = 0.10, 0.085
BAND_TOP = WALL_TOP + BAND_RISE
ROOF = kit.inset_rect(HALL, BAND_DEPTH)
ROOF_COLUMNS = 3
STACK_CENTRE, STACK_SIZE, STACK_TOP = (0.75, 0.12), 0.34, 1.58
GUY_SITES = ((0.46, 0.12), (0.75, 0.42), (0.75, -0.18))
RAIL_X, RAIL_Z = -0.35, 0.66
X_AXIS, Y_AXIS, Z_AXIS = (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)

STATIONS = [
    (0.35, -0.40), (0.715, -0.40), (1.08, -0.40), (1.08, 0.12), (1.08, 0.64), (0.37, 0.64), (0.0, 0.64), (-0.37, 0.64),
    (-1.08, 0.64), (-1.08, 0.12), (-1.08, -0.40), (-0.815, -0.40), (-0.55, -0.40),
]
BAND_SIDE_RUNS = {
    "K": ("band_S0", "band_S1", "band_S2"), "F": ("band_N0", "band_N1", "band_N2"), "L": ("band_W",), "R": ("band_E",),
}
BAND_RUNS = {
    "band_S0": (10, 12, True, False), "band_S1": (12, 0, False, False), "band_S2": (0, 2, False, True),
    "band_E": (2, 4, True, True), "band_N2": (4, 5, True, False), "band_N1": (5, 7, False, False),
    "band_N0": (7, 8, False, True), "band_W": (8, 10, True, True),
}
NODE_PARTS, PARENT, ANCHOR_HOSTS = states.NODE_PARTS, states.PARENT, states.ANCHOR_HOSTS
BUTTRESS_SITES = {"buttress_S0": (-0.815, -1), "buttress_S1": (0.715, -1), "buttress_N0": (-0.60, 1), "buttress_N1": (0.60, 1)}
FIXED_AXES = {"gantry_rail": X_AXIS, "stockpile": Z_AXIS}
RUBBLE = (
    ("rubble_0", (0.70, 0.12), (0.20, 0.20, 0.18), 12.0, SLAB, FLOOR),
    ("rubble_1", (0.15, 0.20), (0.50, 0.34, 0.16), 24.0, SLAB, FLOOR),
    ("rubble_2", (-0.68, 0.02), (0.34, 0.28, 0.16), -18.0, SLAB, FLOOR),
    ("rubble_3", (0.55, -0.72), (0.26, 0.20, 0.10), 31.0, SLAB, kit.DECK_HEIGHT),
    ("rubble_4", (0.10, 0.02), (0.60, 0.07, 0.07), 55.0, IRON, FLOOR + 0.20),
)


def station_pairs():
    """(outer, inner) plan points of every wall station; inner is the outer pulled in by the wall thickness."""
    x0, x1, y0, y1 = HALL
    pairs = []
    for x, y in STATIONS:
        ix = x - WALL_THICKNESS if x == x1 else x + WALL_THICKNESS if x == x0 else x
        iy = y - WALL_THICKNESS if y == y1 else y + WALL_THICKNESS if y == y0 else y
        pairs.append(((x, y), (ix, iy)))
    return pairs


def footing(hp, wear):
    return kit.footing_course(hp, FOOTPRINT, kit.outset_rect(HALL, PLINTH_OUTSETS[0]))


def plinth(hp, wear):
    part = kit.plinth_steps(hp, HALL, GATE, WALL_THICKNESS, outsets=PLINTH_OUTSETS)
    return part


def covered_strips(wear, heights):
    """Wall strips whose outer part is hidden under a roof band run that is present and still in place."""
    covered = {}
    for name, (first, last, _, _) in BAND_RUNS.items():
        strips = range(first, last) if first < last else ()
        covered.update({i: BAND_DEPTH / WALL_THICKNESS for i in strips if is_settled(name, wear) and heights[i] == WALL_TOP and heights[i + 1] == WALL_TOP})
    return covered


def expanded_covered(covered, spans):
    """Logical strip shares on the chamfered runs. A corner cut is covered when both strips around it are, up to the line
    through the inner mitre points of the two bands (they cover a square of BAND_DEPTH at the hall corner)."""
    out = {spans[i][1]: share for i, share in covered.items()}
    corner_share = (2 * BAND_DEPTH - kit.CORNER_CHAMFER) / (2 * WALL_THICKNESS)
    for k, (first, last) in enumerate(spans):
        if first != last and k - 1 in covered and k in covered:
            out[first] = corner_share
    return out


def walls(hp, wear):
    part = StructPart("walls", hp, pivot=(0.0, 0.12, FLOOR))
    pairs = station_pairs()
    heights = states.wall_heights(wear)
    header = not states.is_gone(wear, "wall_header")
    caps = (min(heights[0], GATE_TOP), min(heights[-1], GATE_TOP)) if header else None
    outer, inner, spans = kit.chamfer_corners([p[0] for p in pairs], [p[1] for p in pairs], kit.CORNER_CHAMFER)
    stretched = [h for h, (first, last) in zip(heights, spans) for _ in range(last - first + 1)]
    covered = expanded_covered(covered_strips(wear, heights), spans)
    kit.wall_chain(part, outer, inner, FLOOR, stretched, cap_heights=caps, covered_tops=covered, relief=0.36)
    part.markers["smoke_hall"] = V(0.0, 0.18, FLOOR + 0.2)
    part.markers["smoke_break"] = V(0.0, HALL[3] - 0.07, FLOOR + 0.15)
    return part


def wall_header(hp, wear):
    part = StructPart("wall_header", hp, pivot=((GATE[0] + GATE[1]) / 2, HALL[2] + WALL_THICKNESS / 2, GATE_TOP))
    y0 = HALL[2]
    drop = ("L", "R", "B") + resting(wear, "wall_header", ("T",), "band_S1", "roof_0", "roof_1")
    part.box(box_pts(GATE[0], GATE[1], y0, y0 + WALL_THICKNESS, GATE_TOP, WALL_TOP), SLAB, drop=drop, ch=0.0, relief=0.36)
    return part


def band_ends(name):
    """Outer and inner plan points of both ends of a roof band run, mitred at the hall corners."""
    first, last, mitre_start, mitre_end = BAND_RUNS[name]
    start, end = Vector(STATIONS[first]), Vector(STATIONS[last])
    direction = (end - start).normalized()
    inward = Vector((-direction.y, direction.x))
    inner_start = start + inward * BAND_DEPTH + (direction * BAND_DEPTH if mitre_start else Vector((0, 0)))
    inner_end = end + inward * BAND_DEPTH - (direction * BAND_DEPTH if mitre_end else Vector((0, 0)))
    return (start, end), (inner_start, inner_end), direction


def is_settled(name, wear):
    """Present and not moved at all."""
    state = states.STATE[wear]
    return not states.is_gone(wear, name) and name not in state.get("shift", {}) and not state.get("hinge", {}).get(name)


def resting(wear, part, faces, *neighbours):
    """The one face-dropping rule: `faces` of `part` are dropped only while the part itself and every neighbour that hides
    them are settled. A face of a part that is moved in this state, or whose hiding neighbour is, is kept."""
    return tuple(faces) if all(is_settled(name, wear) for name in (part, *neighbours)) else ()


def run_beside(name, at_start):
    first, last = BAND_RUNS[name][:2]
    for other, (o_first, o_last, _, _) in BAND_RUNS.items():
        if (o_last == first) if at_start else (o_first == last):
            return other
    return name


def band_segment(hp, wear, name):
    (start, end), (inner_start, inner_end), direction = band_ends(name)
    mid = (start + end) / 2
    part = StructPart(name, hp, pivot=(mid.x, mid.y, WALL_TOP))
    corners = {
        "a": V(start.x, start.y, WALL_TOP), "b": V(end.x, end.y, WALL_TOP),
        "c": V(inner_end.x, inner_end.y, WALL_TOP), "d": V(inner_start.x, inner_start.y, WALL_TOP),
        "e": V(inner_start.x, inner_start.y, BAND_TOP), "f": V(inner_end.x, inner_end.y, BAND_TOP),
    }
    a, b, c, d, e, f = (corners[k] for k in "abcdef")
    face = part.face([a, b, f, e], TEAM, True)
    if part.hp:
        part.bolt_ring(face, 0.12, inset=0.03)
    part.face([d, c, f, e][::-1], SLAB)
    if not resting(wear, name, ("B",)):
        part.face([a, d, c, b], SLAB)
    if not resting(wear, name, ("S",), run_beside(name, True)):
        part.face([a, e, d], SLAB)
    if not resting(wear, name, ("E",), run_beside(name, False)):
        part.face([b, c, f], SLAB)
    return part


def side_neighbour(index, side):
    """The part standing against the L or R side of a roof panel."""
    other = index - 1 if side == "L" else index + 1
    return f"roof_{other}" if 0 <= other < ROOF_COLUMNS else BAND_SIDE_RUNS[side][0]


def uncovered_spans(side, low, high, wear):
    """X intervals of the K or F end of a panel (low to high) that no settled band run stands against."""
    spans = [(low, high)]
    for name in BAND_SIDE_RUNS[side]:
        if not is_settled(name, wear):
            continue
        (start, end), _, _ = band_ends(name)
        cut_low, cut_high = sorted((start.x, end.x))
        spans = [piece for a, b in spans for piece in ((a, min(b, cut_low)), (max(a, cut_high), b)) if piece[1] - piece[0] > 1e-6]
    return spans


def roof_panel_drops(index, wear):
    """Contact faces of a panel: its K and F ends (rebuilt where no band stands) and the L and R sides against a settled neighbour."""
    name = f"roof_{index}"
    sides = tuple(side for side in "LR" if resting(wear, name, (side,), side_neighbour(index, side)))
    return ("K", "F") + resting(wear, name, ("B",)) + sides


def roof_end_faces(part, index, wear, a, b):
    """The K and F end faces on the x spans where no band covers them."""
    x0, x1, y0, y1 = ROOF
    z0 = BAND_TOP - 0.06
    for side, y, flip in (("K", y0, True), ("F", y1, False)):
        for low, high in uncovered_spans(side, a, b, wear):
            quad = [V(low, y, z0), V(high, y, z0), V(high, y, BAND_TOP), V(low, y, BAND_TOP)]
            part.face(quad if flip else quad[::-1], SLAB)


def roof_panel(hp, wear, index):
    x0, x1, y0, y1 = ROOF
    width = (x1 - x0) / ROOF_COLUMNS
    a, b = x0 + index * width, x0 + (index + 1) * width
    part = StructPart(f"roof_{index}", hp, pivot=((a + b) / 2, y0, BAND_TOP))
    part.box(box_pts(a, b, y0, y1, BAND_TOP - 0.06, BAND_TOP), SLAB, drop=roof_panel_drops(index, wear), ch=0.0, relief=0.3)
    roof_end_faces(part, index, wear, a, b)
    if index == 1:
        part.markers["smoke_roof"] = V((a + b) / 2, (y0 + y1) / 2, BAND_TOP)
    return part


def skylight_rib(hp, wear, index):
    y = (-0.06, 0.20)[index]
    part = StructPart(f"rib_{index}", hp, pivot=(-0.20, y, BAND_TOP))
    pts = rect_pts((-0.80, 0.40, y - 0.06, y + 0.06), BAND_TOP, (-0.80, 0.40, y - 0.04, y + 0.04), BAND_TOP + 0.06)
    part.box(pts, SLAB, drop=resting(wear, part.name, ("B",), "roof_0", "roof_1"), roles={"T": GLASS}, ch=0.0)
    return part


def roof_vent(hp, wear, index):
    x = (-0.15, 0.15)[index]
    part = StructPart(f"vent_{index}", hp, pivot=(x, 0.30, BAND_TOP))
    faces = part.box(box_pts(x - 0.08, x + 0.08, 0.30, 0.42, BAND_TOP, BAND_TOP + 0.08), IRON, drop=resting(wear, part.name, ("B",)), ch=0.0)
    if part.hp and "K" in faces and faces["K"].is_valid:
        part.slots(faces["K"], 4, 0.006, SCORCH)
    return part


def buttress(hp, wear, name):
    x, side = BUTTRESS_SITES[name]
    top = states.STATE[wear].get("buttress", {}).get(name, 0.92)
    wall_y = HALL[2] if side < 0 else HALL[3]
    depth = PLINTH_OUTSETS[1]
    near = wall_y + side * depth
    far = wall_y + side * 0.025
    lo, hi = sorted((wall_y, near)), sorted((wall_y, far))
    pts = rect_pts((x - 0.08, x + 0.08, lo[0], lo[1]), FLOOR, (x - 0.08, x + 0.08, hi[0], hi[1]), top)
    part = StructPart(name, hp, pivot=(x, wall_y, FLOOR))
    part.box(pts, SLAB, drop=("B", "F" if side < 0 else "K"), ch=0.0, relief=0.3)
    return part


def gate_frame(hp, wear):
    jamb_top = states.STATE[wear].get("frame_top")
    return kit.gate_frame(hp, HALL[2], GATE, FLOOR, GATE_TOP, jamb_top=jamb_top)


def gate_door(hp, wear):
    return kit.slab_door(hp, HALL[2], GATE, FLOOR, GATE_TOP)


def gantry_rail(hp, wear):
    part = StructPart("gantry_rail", hp, pivot=(RAIL_X, HALL[3] - WALL_THICKNESS, RAIL_Z + 0.07))
    pts = box_pts(RAIL_X - 0.035, RAIL_X + 0.035, HALL[2] + WALL_THICKNESS - 0.005, HALL[3] - WALL_THICKNESS + 0.02, RAIL_Z, RAIL_Z + 0.07)
    part.box(pts, IRON, drop=resting(wear, "gantry_rail", ("B",)), ch=0.0, bolts=0.1)
    return part


def gantry(hp, wear):
    y = HALL[2] + WALL_THICKNESS + 0.20
    part = StructPart("gantry", hp, pivot=(RAIL_X, y, RAIL_Z))
    part.box(box_pts(RAIL_X - 0.07, RAIL_X + 0.07, y - 0.08, y + 0.08, RAIL_Z - 0.12, RAIL_Z), IRON, drop=resting(wear, "gantry", ("B",)), ch=0.0, bolts=0.06)
    part.markers["anchor_gantry_hook"] = V(RAIL_X, y, RAIL_Z - 0.12)
    return part


def stack(hp, wear):
    top = states.STATE[wear].get("stack_top")
    drops = {"base_drop": resting(wear, "stack", ("B",), "roof_2"), "cap_drop": resting(wear, "stack", ("B",))}
    return kit.stub_stack(hp, STACK_CENTRE, BAND_TOP, STACK_SIZE, top or STACK_TOP, cap=top is None, **drops)


def guy_anchors(hp, wear):
    return kit.guy_anchors(hp, GUY_SITES, BAND_TOP)


def stockpile(hp, wear):
    part = StructPart("stockpile", hp, pivot=(-1.03, -0.73, kit.DECK_HEIGHT))
    z = kit.DECK_HEIGHT
    for k, (length, shift) in enumerate(((0.50, 0.0), (0.44, 0.03), (0.38, -0.02))):
        cx = -1.03 + shift
        part.box(box_pts(cx - length / 2, cx + length / 2, -0.82, -0.64, z, z + 0.07), SLAB, ch=0.01, relief=0.0)
        z += 0.07
    return part


def rubble(hp, name, centre, size, yaw, region, base_z):
    part = StructPart(name, hp, pivot=(centre[0], centre[1], base_z))
    sx, sy, sz = size
    part.box(box_pts(centre[0] - sx / 2, centre[0] + sx / 2, centre[1] - sy / 2, centre[1] + sy / 2, base_z, base_z + sz), region, ch=0.015)
    part.rotate("Z", yaw, (centre[0], centre[1], base_z))
    return part


def local_transform(part, wear):
    """The part's own hinge turn and shift for this state, about its pivot (identity when it has neither)."""
    state = states.STATE[wear]
    degrees = state.get("hinge", {}).get(part.name, 0.0)
    shift = state.get("shift", {}).get(part.name, (0.0, 0.0, 0.0))
    if not degrees and not any(shift):
        return Matrix.Identity(4)
    return kit.hinge_matrix(part.pivot, axis_of(part.name), degrees, shift)


def axis_of(name):
    if name in FIXED_AXES:
        return FIXED_AXES[name]
    if name.startswith(("roof_", "vent_")):
        return X_AXIS
    if name.startswith("band_"):
        return tuple(band_ends(name)[2]) + (0.0,)
    return Y_AXIS


def effective_transforms(parts, wear):
    by_name = {part.name: part for part in parts}
    cache = {}

    def effective(name):
        if name not in cache:
            own = local_transform(by_name[name], wear)
            parent = PARENT.get(name)
            cache[name] = effective(parent) @ own if parent in by_name else own
        return cache[name]

    return {name: effective(name) for name in by_name}


def rest_parts(hp, wear):
    parts = [footing(hp, wear), plinth(hp, wear), walls(hp, wear), gate_frame(hp, wear), gate_door(hp, wear), gantry_rail(hp, wear), gantry(hp, wear), stack(hp, wear), guy_anchors(hp, wear), stockpile(hp, wear)]
    parts += [wall_header(hp, wear)]
    parts += [band_segment(hp, wear, name) for name in BAND_RUNS]
    parts += [roof_panel(hp, wear, i) for i in range(ROOF_COLUMNS)]
    parts += [skylight_rib(hp, wear, i) for i in range(2)]
    parts += [roof_vent(hp, wear, i) for i in range(2)]
    parts += [buttress(hp, wear, name) for name in BUTTRESS_SITES]
    if states.STATE[wear].get("rubble"):
        parts += [rubble(hp, *entry) for entry in RUBBLE]
    return [part for part in parts if not states.is_gone(wear, part.name)]


def build(hp, wear):
    parts = rest_parts(hp, wear)
    by_name = {part.name: part for part in parts}
    for name, matrix in effective_transforms(parts, wear).items():
        if name in NODE_PARTS:
            by_name[name].node_matrix = matrix
        else:
            by_name[name].transform(matrix)
    for index, part in enumerate(parts):
        part.finish(index)
    anchors = {}
    for part in parts:
        anchors.update(part.markers)
    if not states.STATE[wear].get("smoke"):
        anchors = {name: pos for name, pos in anchors.items() if not name.startswith("smoke_")}
    return parts, anchors


def node_transforms(parts):
    """World transform of every part whose damage is carried by its node (the mesh stays at rest around its pivot)."""
    return {part.name: part.node_matrix for part in parts if part.node_matrix is not None}
