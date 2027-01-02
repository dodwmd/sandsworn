"""Plinth kit shared by every Meridian structure: footing course, stepped plinth, damping pads, gate bay, stub stack,
wall chain, and joint and board-mark relief.

Pure geometry on top of harvester_geo.Part (bmesh in world space, tiles, +Y forward, z 0 at the slab underside). A
structure is authored at its footprint (centre 0, 0); the gate bay faces south (-Y), the leeward stack stands east.
Every function takes `hp` and builds the same large forms in the low and the high poly. Hidden contact faces are
deleted, never left coincident, and no two visible faces face each other closer than the bake cage (0.035 tile).
"""

import math

import bmesh
from mathutils import Matrix, Vector

from harvester_geo import GLASS, IRON, SCORCH, SLAB, TEAM, Part, V, box_pts

FOOTING, PAD, GROOVE, BOARD_B, BOARD_C = 13, 14, 15, 16, 17
BOARD_TONES = (SLAB, BOARD_B, BOARD_C)
DECK_HEIGHT, RING_WIDTH, RING_HEIGHT = 0.10, 0.12, 0.08
BOLT_RADIUS, BOLT_HEIGHT, BOLT_PITCH = 0.015, 0.012, 0.5
PAD_ALONG, PAD_ACROSS, PAD_HEIGHT, PAD_INSET = 0.15, 0.08, 0.06, 0.02
DOOR_SETBACK = 0.045
LOW_CHAMFER_MIN = 0.019
SEAM_DEPTH, SEAM_WIDTH = 0.014, 0.02
TIE_RADIUS, TIE_HEIGHT = 0.011, 0.003
BOARD, BOARD_GROOVE, BOARD_DEPTH, BOARD_SLOPE = 0.12, 0.03, 0.012, 0.01
CORNER_CHAMFER = 0.04


class StructPart(Part):
    """A part whose pivot and effect anchors follow every transform; contact faces are dropped through `box`."""

    def __init__(self, name, hp, pivot=(0.0, 0.0, 0.0)):
        super().__init__(name, hp, pivot)
        self.markers = {}
        self.node_matrix = None

    def transform(self, matrix):
        super().transform(matrix)
        self.pivot = matrix @ self.pivot
        self.markers = {key: matrix @ point for key, point in self.markers.items()}

    def face(self, verts, region, team=False):
        corners = [self.bm.verts.new(v) if isinstance(v, Vector) else v for v in verts]
        return super().face(corners, region, team)

    def hexa(self, pts, *args, ch=0.0, **kw):
        return super().hexa(pts, *args, ch=ch if self.hp or ch >= LOW_CHAMFER_MIN else 0.0, **kw)

    def box(self, pts, region, drop=("B",), roles=None, ch=0.0, team=False, relief=0.0, bolts=0.0):
        """A hexahedron with the named faces ("B", "T", "F" +Y, "K" -Y, "L" -X, "R" +X) deleted before any relief."""
        faces = self.hexa(pts, region, roles=roles, ch=ch, team=team, flat_bottom=True, drop_bottom=False)
        bmesh.ops.delete(self.bm, geom=[faces[key] for key in drop if key in faces], context="FACES_ONLY")
        kept = {key: face for key, face in faces.items() if key not in drop}
        if self.hp:
            self.decorate(kept, relief, bolts)
        return kept

    def decorate(self, faces, relief, bolts):
        for face in faces.values():
            if not face.is_valid or face.calc_area() <= 0.035:
                continue
            if relief:
                self.panelize(face, relief)
            elif bolts:
                self.bolt_ring(face, bolts)

    def panelize(self, face, cell):
        """Cast joints: recessed panels with a flush plug at each tie hole, and board marks on vertical panels."""
        if len(face.verts) != 4:
            return
        a, b = (face.verts[0].co - face.verts[1].co).length, (face.verts[0].co - face.verts[3].co).length
        nu, nv = max(1, round(a / cell)), max(1, round(b / cell))
        cells = self.split_grid(face, [i / nu for i in range(nu + 1)], [j / nv for j in range(nv + 1)])
        self.recess(list(cells.values()), SEAM_DEPTH, SEAM_WIDTH)
        for panel in list(cells.values()):
            self.tie_plugs(panel)
            self.board_marks(panel)

    def tie_plugs(self, face):
        """Two dark flush plugs closing the formwork tie holes, at a quarter and three quarters of the panel width."""
        corners = [vert.co.copy() for vert in face.verts]
        normal = face.normal.copy()
        for u in (0.25, 0.75):
            point = corners[0].lerp(corners[1], u).lerp(corners[3].lerp(corners[2], u), 0.5)
            self.bolt(point, normal, TIE_RADIUS, TIE_HEIGHT, SCORCH)

    def board_marks(self, face, board=BOARD):
        """Horizontal formwork grooves on a vertical quad: thin recessed strips between boards."""
        if len(face.verts) != 4 or abs(face.normal.z) > 0.3:
            return
        along_u = face.verts[1].co - face.verts[0].co
        along_v = face.verts[3].co - face.verts[0].co
        vertical = abs(along_v.z) > abs(along_u.z)
        length = (along_v if vertical else along_u).length
        boards = round(length / board)
        if boards < 2:
            return
        half = BOARD_GROOVE / length / 2
        cuts = [0.0]
        for i in range(1, boards):
            cuts += [i / boards - half, i / boards + half]
        cuts.append(1.0)
        grid = self.split_grid(face, [0.0, 1.0], cuts) if vertical else self.split_grid(face, cuts, [0.0, 1.0])
        grooves = [cell for (i, j), cell in grid.items() if (j if vertical else i) % 2 == 1]
        for (i, j), cell in grid.items():
            index = j if vertical else i
            if index % 2 == 0:
                cell[self.reg] = float(BOARD_TONES[(index // 2) % len(BOARD_TONES)])
        self.recess(grooves, BOARD_DEPTH, BOARD_SLOPE, GROOVE)

    def hex_bolt(self, point, normal=(0.0, 0.0, 1.0)):
        self.bolt(Vector(point), Vector(normal), BOLT_RADIUS, BOLT_HEIGHT)


def inset_rect(r, amount):
    return (r[0] + amount, r[1] - amount, r[2] + amount, r[3] - amount)


def outset_rect(r, amount):
    return inset_rect(r, -amount)


def ring_pieces(outer, inner, gate=None, hide_inner=False):
    """Boxes (x0, x1, y0, y1, dropped faces) of a rectangular ring; the south run is split at the gate opening.

    South and north run the full outer length, west and east fit between them. Contact faces are always dropped; the face
    toward the inner rectangle is dropped too when `hide_inner` (it would face a void or the wall)."""
    ox0, ox1, oy0, oy1 = outer
    ix0, ix1, iy0, iy1 = inner
    south_drop, north_drop = ("B", "F") if hide_inner else ("B",), ("B", "K") if hide_inner else ("B",)
    if gate is None:
        pieces = [(ox0, ox1, oy0, iy0, south_drop)]
    else:
        pieces = [(ox0, gate[0], oy0, iy0, south_drop + ("R",)), (gate[1], ox1, oy0, iy0, south_drop + ("L",))]
    pieces.append((ox0, ox1, iy1, oy1, north_drop))
    west_drop = ("B", "K", "F", "R") if hide_inner else ("B", "K", "F")
    east_drop = ("B", "K", "F", "L") if hide_inner else ("B", "K", "F")
    pieces += [(ox0, ix0, iy0, iy1, west_drop), (ix1, ox1, iy0, iy1, east_drop)]
    return pieces


def pad_sites(footprint, width):
    """Damping pad centres and (size_x, size_y): the four corners and the midspan of each side."""
    x0, x1, y0, y1 = footprint
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    corner = width - 2 * PAD_INSET
    sites = [(x, y, corner, corner) for x in (x0 + width / 2, x1 - width / 2) for y in (y0 + width / 2, y1 - width / 2)]
    sites += [(cx, y0 + width / 2, PAD_ALONG, PAD_ACROSS), (cx, y1 - width / 2, PAD_ALONG, PAD_ACROSS)]
    sites += [(x0 + width / 2, cy, PAD_ACROSS, PAD_ALONG), (x1 - width / 2, cy, PAD_ACROSS, PAD_ALONG)]
    return sites


def bolt_sites(footprint, width, pitch=BOLT_PITCH):
    """Anchor bolts every `pitch` along the centre line of the footing course, offset from the pads."""
    x0, x1, y0, y1 = footprint
    xs = _stations(x0 + width + pitch / 2, x1 - width - pitch / 2, pitch)
    ys = _stations(y0 + width + pitch / 2, y1 - width - pitch / 2, pitch)
    sites = [(x, y0 + width / 2) for x in xs] + [(x, y1 - width / 2) for x in xs]
    return sites + [(x0 + width / 2, y) for y in ys] + [(x1 - width / 2, y) for y in ys]


def _stations(start, stop, pitch):
    count = int(round((stop - start) / pitch))
    return [start + k * pitch for k in range(count + 1)]


def footing_course(hp, footprint, plinth_outer, name="footing", abuts_plinth=False):
    """Raised footing course on the full perimeter, deck pan between it and the plinth, damping pads and anchor bolts.

    With `abuts_plinth` the plinth outer edge is the course's inner edge, so the inner faces (hidden contacts) are dropped."""
    part = StructPart(name, hp)
    top = RING_HEIGHT + DECK_HEIGHT
    inner = inset_rect(footprint, RING_WIDTH)
    for a, b, c, d, drop in ring_pieces(footprint, inner, hide_inner=abuts_plinth):
        part.box(box_pts(a, b, c, d, 0.0, top), FOOTING, drop=drop)
    deck_pan(part, inner, plinth_outer)
    for x, y, sx, sy in pad_sites(footprint, RING_WIDTH):
        pad(part, x, y, sx, sy, top)
    for x, y in bolt_sites(footprint, RING_WIDTH):
        part.hex_bolt((x, y, top))
    return part


def deck_pan(part, inner, hole):
    """The deck surface at z = DECK_HEIGHT between two rectangles, as four quads (the plinth covers the rest)."""
    z = DECK_HEIGHT
    x0, x1, y0, y1 = inner
    hx0, hx1, hy0, hy1 = hole
    quads = [
        (x0, x1, y0, hy0), (x0, x1, hy1, y1), (x0, hx0, hy0, hy1), (hx1, x1, hy0, hy1),
    ]
    for a, b, c, d in quads:
        if b - a > 1e-6 and d - c > 1e-6:
            part.face([V(a, c, z), V(b, c, z), V(b, d, z), V(a, d, z)], SLAB)


def pad(part, x, y, size_x, size_y, base_z):
    faces = part.box(box_pts(x - size_x / 2, x + size_x / 2, y - size_y / 2, y + size_y / 2, base_z, base_z + PAD_HEIGHT), PAD)
    if part.hp and "T" in faces:
        part.slots(faces["T"], 4, 0.006, PAD)


def plinth_steps(hp, hall, gate, wall_thickness, name="plinth", rises=(0.10, 0.10), outsets=(0.18, 0.08), run=0.34):
    """Two plinth step rings around the hall rectangle, the hall floor, and a ramp with a landing up to the gate (south).

    `gate` is (x0, x1) of the opening, or None for a plinth with no way in (no ramp). `outsets` run from the outer step to the inner
    one. Ring k spans outsets[k + 1] to outsets[k] (the last ring ends at the hall wall) and each step is at least 0.05 tile wide. The steps are rings of treads and
    risers only: everything under the treads is a void, so no hidden face exists. The last step top is the hall floor."""
    part = StructPart(name, hp, pivot=(0.0, 0.0, DECK_HEIGHT))
    z0 = DECK_HEIGHT
    outlines = [outset_rect(hall, outset) for outset in outsets] + [hall]
    for rise, outer, inner in zip(rises, outlines, outlines[1:]):
        for a, b, c, d, drop in ring_pieces(outer, inner, gate, hide_inner=True):
            part.box(box_pts(a, b, c, d, z0, z0 + rise), SLAB, drop=drop, ch=0.0)
        z0 += rise
    floor = z0
    hall_floor(part, hall, gate, wall_thickness, floor)
    if gate is not None:
        landing = hall[2] - outsets[1]
        ramp(part, gate, landing - run, landing, hall[2], DECK_HEIGHT, floor)
    return part


def hall_floor(part, hall, gate, wall_thickness, z, cut=CORNER_CHAMFER):
    """Floor inside the walls (corners cut like the wall's inner face), the cut-off corners of the hall outline, and the threshold.

    A `wall_thickness` of 0 floors the whole hall outline (walls stand inside it) and needs no threshold.
    """
    x0, x1, y0, y1 = inset_rect(hall, wall_thickness)
    part.face(_cut_corner_outline((x0, x1, y0, y1), cut, z), SLAB)
    hx0, hx1, hy0, hy1 = hall
    for sx, sy, cx, cy in ((hx0, hy0, 1, 1), (hx1, hy0, -1, 1), (hx1, hy1, -1, -1), (hx0, hy1, 1, -1)):
        corner, along_x, along_y = V(sx, sy, z), V(sx + cx * cut, sy, z), V(sx, sy + cy * cut, z)
        part.face([corner, along_x, along_y] if cx * cy > 0 else [corner, along_y, along_x], SLAB)
    if gate is not None and y0 > hall[2] + 1e-9:
        part.face([V(gate[0], hall[2], z), V(gate[1], hall[2], z), V(gate[1], y0, z), V(gate[0], y0, z)], SLAB)


def _cut_corner_outline(rect, cut, z):
    x0, x1, y0, y1 = rect
    return [
        V(x0 + cut, y0, z), V(x1 - cut, y0, z), V(x1, y0 + cut, z), V(x1, y1 - cut, z),
        V(x1 - cut, y1, z), V(x0 + cut, y1, z), V(x0, y1 - cut, z), V(x0, y0 + cut, z),
    ]


def ramp(part, gate, y_start, y_landing, y_wall, z_low, z_high):
    """A sloped plate from the deck up to a flat landing in front of the wall; the sides stay open to the steps."""
    lip = 0.012
    slope = [
        V(gate[0], y_start, z_low), V(gate[1], y_start, z_low), V(gate[1], y_landing, z_low), V(gate[0], y_landing, z_low),
        V(gate[0], y_start, z_low + lip), V(gate[1], y_start, z_low + lip), V(gate[1], y_landing, z_high), V(gate[0], y_landing, z_high),
    ]
    part.box(slope, SLAB, drop=("B", "F"), ch=0.0, roles={"T": FOOTING})
    part.box(box_pts(gate[0], gate[1], y_landing, y_wall, z_low, z_high), SLAB, drop=("B", "K", "F"), ch=0.0, roles={"T": FOOTING})


def wall_chain(part, outer, inner, floor, heights, cap_heights=None, covered_tops=None, region=SLAB, relief=0.0, inner_heights=None):
    """An open run of wall between matching outer and inner plan points, counter-clockwise, top height per station.

    Outer and inner quads, the top strip and both end caps are built; there is no bottom and no face between stations of
    the same wall. `inner_heights` (default the same as `heights`) gives the inner face its own top heights, for a top that
    slopes across the wall thickness. `covered_tops` maps a strip index to the share of the wall thickness, from the outer
    face, that another part covers: that share has no top face (it would be a hidden contact face), the rest is still closed."""
    count = len(outer)
    covered_tops = covered_tops or {}
    inner_heights = heights if inner_heights is None else inner_heights
    for i in range(count - 1):
        wall_quad(part, outer[i], outer[i + 1], floor, heights[i], heights[i + 1], region, relief, flip=False)
        wall_quad(part, inner[i], inner[i + 1], floor, inner_heights[i], inner_heights[i + 1], region, relief, flip=True)
        share = covered_tops.get(i, 0.0)
        if share < 1.0:
            start, end = _toward(outer[i], inner[i], share), _toward(outer[i + 1], inner[i + 1], share)
            h0, h1 = (heights[j] + (inner_heights[j] - heights[j]) * share for j in (i, i + 1))
            planar_faces(part, [V(*start, h0), V(*end, h1), V(*inner[i + 1], inner_heights[i + 1]), V(*inner[i], inner_heights[i])], region)
    first, last = cap_heights or (heights[0], heights[-1])
    cap(part, outer[0], inner[0], floor, first, region, start=True)
    cap(part, outer[-1], inner[-1], floor, last, region, start=False)


def chamfer_corners(outer, inner, size):
    """Cut every turning station of a wall run by `size` along both runs; returns the new runs and each station's span in them."""
    new_outer, new_inner, spans = [], [], []
    for k in range(len(outer)):
        if 0 < k < len(outer) - 1 and _turns(outer[k - 1], outer[k], outer[k + 1]):
            spans.append((len(new_outer), len(new_outer) + 1))
            for points, cut in ((outer, new_outer), (inner, new_inner)):
                cut += [_step(points[k], points[k - 1], size), _step(points[k], points[k + 1], size)]
        else:
            spans.append((len(new_outer), len(new_outer)))
            new_outer.append(outer[k])
            new_inner.append(inner[k])
    return new_outer, new_inner, spans


def _turns(a, b, c):
    return abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 1e-9


def _step(point, towards, size):
    length = math.hypot(towards[0] - point[0], towards[1] - point[1])
    return (point[0] + (towards[0] - point[0]) * size / length, point[1] + (towards[1] - point[1]) * size / length)


def _toward(point, target, share):
    return (point[0] + (target[0] - point[0]) * share, point[1] + (target[1] - point[1]) * share)


def planar_faces(part, quad, region):
    """One quad when its four corners are coplanar, else two triangles (a sloped top strip at a mitred corner)."""
    normal = (quad[1] - quad[0]).cross(quad[3] - quad[0]).normalized()
    if abs((quad[2] - quad[0]).dot(normal)) < 1e-6:
        part.face(quad, region)
    else:
        part.face([quad[0], quad[1], quad[2]], region)
        part.face([quad[0], quad[2], quad[3]], region)


def wall_quad(part, a, b, floor, ha, hb, region, relief, flip):
    quad = [V(*a, floor), V(*b, floor), V(*b, hb), V(*a, ha)]
    face = part.face(quad[::-1] if flip else quad, region)
    if part.hp and relief and face.calc_area() > 0.035:
        part.panelize(face, relief)


def cap(part, outer, inner, floor, height, region, start):
    quad = [V(*inner, floor), V(*outer, floor), V(*outer, height), V(*inner, height)]
    part.face(quad if start else quad[::-1], region)


def gate_frame(hp, wall_y, gate, z0, z1, width=0.10, proud=0.04, jamb_top=None, name="gate_frame", team=True):
    """Jambs and head proud of the south wall face around the opening; the front faces carry the TEAM mask when `team`.

    With `jamb_top` set the head is gone and the jambs end there (a ruined frame)."""
    part = StructPart(name, hp, pivot=((gate[0] + gate[1]) / 2, wall_y - proud / 2, z0))
    x0, x1 = gate
    front = {"K": (TEAM, True)} if team else {}
    top = z1 + width if jamb_top is None else jamb_top
    for a, b in ((x0 - width, x0), (x1, x1 + width)):
        part.box(box_pts(a, b, wall_y - proud, wall_y, z0, top), SLAB, drop=("B", "F"), roles=front, ch=0.015)
    if jamb_top is None:
        part.box(box_pts(x0, x1, wall_y - proud, wall_y, z1, z1 + width), SLAB, drop=("F", "L", "R", "B"), roles=front, ch=0.015)
    part.markers["anchor_gate_dust"] = V((x0 + x1) / 2, wall_y - 0.06 - proud, z0)
    return part


def slab_door(hp, wall_y, gate, z0, z1, thickness=0.05, name="gate_door"):
    """A sliding slab door in the middle of the wall thickness; it rises into the header pocket above the opening."""
    y0 = wall_y + DOOR_SETBACK
    part = StructPart(name, hp, pivot=((gate[0] + gate[1]) / 2, y0 + thickness / 2, (z0 + z1) / 2))
    faces = part.box(box_pts(gate[0], gate[1], y0, y0 + thickness, z0, z1), IRON, drop=("B", "T", "L", "R"), ch=0.0, bolts=0.12)
    if part.hp and "K" in faces and faces["K"].is_valid:
        cells = part.split_grid(faces["K"], [0, 0.08, 0.92, 1], [0, 0.1, 0.9, 1])
        part.recess([cells[(1, 1)]], 0.006, 0.002)
    return part


def stub_stack(hp, centre, base_z, size, shaft_top, cap=True, name="stack", base_drop=("B",), cap_drop=("B",)):
    """Square base block, tapering shaft and a lipped cap (no wider on top than 15% over the shaft)."""
    cx, cy = centre
    part = StructPart(name, hp, pivot=(cx, cy, base_z))
    block_top = base_z + 0.12
    shaft_in = 0.14 * size
    taper_top = shaft_top - (0.04 if cap else 0.0)
    part.box(box_pts(cx - size / 2, cx + size / 2, cy - size / 2, cy + size / 2, base_z, block_top), SLAB, drop=base_drop, ch=0.02, relief=0.3)
    lower, upper = size * 0.82, size * 0.82 - shaft_in
    part.box(_frustum(cx, cy, lower, upper, block_top, taper_top), SLAB, drop=("B",), ch=0.015, relief=0.3)
    if cap:
        part.box(_frustum(cx, cy, upper * 1.12, upper * 1.12, taper_top, shaft_top), IRON, drop=cap_drop, ch=0.01)
    part.markers["anchor_stack_dust"] = V(cx, cy, shaft_top)
    return part


WINDOW_U, WINDOW_V = (0.14, 0.30, 0.44, 0.56, 0.70, 0.86), (0.60, 0.74)


def cast_windows(part, south_y, centre_offset, min_area=0.25):
    """Cast joints on every long outer wall face, with three window slits in the upper third of each outer wall north of south_y.

    Outward is measured from the hall centre moved back by centre_offset along Y. Faces under `min_area` are left alone."""
    for face in list(part.bm.faces):
        if not face.is_valid or face.calc_area() < min_area or abs(face.normal.z) > 0.1:
            continue
        centre = face.calc_center_median()
        if centre.y < south_y + 0.1 or face.normal.dot(V(centre.x, centre.y - centre_offset, 0.0)) <= 0:
            part.panelize(face, 0.36)
            continue
        cells = part.split_grid(face, [0.0, *WINDOW_U, 1.0], [0.0, *WINDOW_V, 1.0])
        slits = [cells[(i, 1)] for i in (1, 3, 5)]
        part.recess(slits, 0.015, 0.0, GLASS)
        for cell in cells.values():
            if cell.is_valid and cell not in slits:
                part.panelize(cell, 0.36)


def guy_anchors(hp, sites, base_z, name="guy_anchors"):
    """Steel anchor plates with an eye lug set into the roof slab, one per (x, y) site, for the stack guy lines."""
    part = StructPart(name, hp, pivot=(sites[0][0], sites[0][1], base_z))
    for x, y in sites:
        part.box(box_pts(x - 0.04, x + 0.04, y - 0.04, y + 0.04, base_z, base_z + 0.014), IRON, ch=0.004, bolts=0.05)
        part.box(box_pts(x - 0.012, x + 0.012, y - 0.03, y + 0.03, base_z + 0.014, base_z + 0.05), IRON, ch=0.004)
    return part


def _frustum(cx, cy, lower, upper, z0, z1):
    lo, up = lower / 2, upper / 2
    return [
        V(cx - lo, cy - lo, z0), V(cx + lo, cy - lo, z0), V(cx + lo, cy + lo, z0), V(cx - lo, cy + lo, z0),
        V(cx - up, cy - up, z1), V(cx + up, cy - up, z1), V(cx + up, cy + up, z1), V(cx - up, cy + up, z1),
    ]


def hinge_matrix(origin, axis, degrees, shift=(0.0, 0.0, 0.0)):
    turn = Matrix.Translation(Vector(origin)) @ Matrix.Rotation(math.radians(degrees), 4, Vector(axis).normalized()) @ Matrix.Translation(-Vector(origin))
    return Matrix.Translation(Vector(shift)) @ turn

