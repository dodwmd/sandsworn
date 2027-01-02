"""Tessarine artillery geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns TPart objects (bmesh in world space, +Y forward, tiles) and effect anchors for wear 100 / 60 / 25 / 0
(0 = wreck). Every part is built at rest; damage is the node transform in tess_artillery_states, so a part's pivot, axis and
anchors stay on its joint. Cloth is closed slabs (tess_kit), holes and wreck stubs are that state's geometry.

Layout, +Y forward: a rectangular tube frame (two rails, two cross tubes) lifted 0.185 above the sand, carried by four small open
bogies (two balloon wheels under a canvas-wrapped tread band, canvas covers outside) with a 0.35 gap between the front and rear pair,
and two outrigger feet behind, each turned 12 degrees outward at its rear end. Two canvas-covered pedestals carry a short cradle
(two rails 0.56 long and a cross-bar) on a trunnion; a long canvas-wrapped barrel 0.85 long slides in a sleeve ring at the front of
the cradle and stands 0.45 clear of it, and a TEAM cheek plate sits on each cradle rail. Behind the trunnion a canvas-backed shield
plate (lined with a bowed canvas sheet on its front) rises from the rear cross tube and carries a bowed TEAM roof; a slatted canvas
apron hangs from a top rail under its front edge, and a small ammo bin with a canvas lid sits at the rear. The cradle turns about
the trunnion for elevation and nothing on it comes within 0.001 tile of a static part between 0 and 25 degrees.
"""

import math

import bmesh
from mathutils import Matrix, Vector

import tess_artillery_solids as solids
import tess_artillery_states as states
import tess_palette as pal
from harvester_geo import V, lerp, tri_count
from structure_kit import hinge_matrix
from tess_kit import Cloth, TPart, bowed_patch

__all__ = ["ANCHOR_HOSTS", "build", "node_transforms", "parents", "tri_count"]
ANCHOR_HOSTS, parents = states.ANCHOR_HOSTS, states.parents
TUBE_R = states.TUBE_R
RAIL_Z, POD_R = states.RAIL_Z, states.POD_R
RAIL_TOP = RAIL_Z + TUBE_R
POD_HALF_GAP, POD_YC = 0.045, 0.42
POD_X = (0.32, 0.45)
TREAD_WRAP_Z = 0.045
LUG_PITCH, LUG_R = 0.045, 0.011
TRUNNION, BARREL_Z = states.TRUNNION, states.BARREL_Z
PEDESTAL_X, PEDESTAL_HALF_Y, PEDESTAL_BOTTOM, PEDESTAL_TOP = (0.217, 0.29), 0.09, 0.39, 0.70
SLEEVE_Y, SLEEVE_R = states.SLEEVE_Y, (0.056, 0.095)
BARREL_PROFILE = ((0.0, 0.058), (0.10, 0.058), (0.12, 0.048), (0.60, 0.048), (0.62, 0.054), (0.70, 0.054), (0.72, 0.048), (0.80, 0.048), (0.85, 0.062))
MUZZLE_Y, MUZZLE_FLARE, BARREL_WRAP = 0.85, 0.80, (0.0, 0.80)
BARREL_SIDES = 12
CHEEK_X, CHEEK_Y, CHEEK_Z, CHEEK_BOW, CHEEK_CELLS = 0.262, (0.145, 0.40), (0.455, 0.71), 0.035, (2, 2)
CHEEK_STUB = {(0, 0)}
FOOT_TOP_Z = 0.3
FOOT_X, FOOT_OUTLINE = (0.30, 0.40), ((-0.50, 0.40), (-0.50, 0.17), (-0.69, 0.155), (-0.695, 0.24))
FOOT_SPLAY_DEGREES, FOOT_HINGE = 12.0, (0.30, -0.50)
SHIELD_Y, SHIELD_HALF, SHIELD_THICK, SHIELD_BOW, SHIELD_CELLS = -0.60, 0.20, 0.045, 0.05, (3, 3)
WALL_Z, PLATE_TOP, ROOF_Z, ROOF_END, ROOF_CELLS = (0.40, 0.655), 0.675, 0.68, -0.30, (3, 2)
ROOF_STUB = {(0, 0), (1, 0), (2, 0)}
APRON_Y, APRON_TOP, APRON_BOTTOM, APRON_BOW = states.APRON_PIVOT[1], states.APRON_PIVOT[2], 0.155, 0.05
SLAT_ROWS = states.APRON_CELLS[1]
BIN_X, BIN_Y, BIN_Z, LID_Z = (-0.17, 0.17), (-0.68, -0.60), (0.405, 0.47), (0.47, 0.49)
TARP_Z, TARP_BOW = 0.425, 0.05


def segs(hp):
    return 16 if hp else 8


def skin(wear):
    """Canvas, or the scorched remnant of it at the wreck (chapter 11 section 5: no untagged cloth survives)."""
    return pal.SCORCH if wear == 0 else pal.CANVAS


def slat_relief(u, v):
    """Slat rows on the apron: each row ridges toward its middle, as heights along the skin normal (high poly only)."""
    return 0.014 * (1.0 - abs(2.0 * ((v * SLAT_ROWS) % 1.0) - 1.0)) - 0.007


def member_tubes(P, node, segs):
    for host, start, end, radius in states.MEMBERS.values():
        if host == node:
            P.tube(V(*start), V(*end), radius, pal.SPAR, segs)


def pedestal(hp, side, wear):
    """The trunnion bracket: a canvas-covered housing on a dark iron foot, the inner face and the underside stay iron."""
    P = TPart("pedestal_R" if side > 0 else "pedestal_L", hp)
    y = TRUNNION[1]
    outline = [(y - PEDESTAL_HALF_Y, PEDESTAL_BOTTOM), (y + PEDESTAL_HALF_Y, PEDESTAL_BOTTOM), (y + PEDESTAL_HALF_Y / 2, PEDESTAL_TOP), (y - PEDESTAL_HALF_Y / 2, PEDESTAL_TOP)]
    x0, x1 = sorted((side * PEDESTAL_X[0], side * PEDESTAL_X[1]))
    outer = "end" if side > 0 else "start"
    solids.extrude_x(P, outline, x0, x1, lambda kind, a=None, b=None: skin(wear) if kind == outer or (kind == "side" and a[1] + b[1] > 2 * PEDESTAL_BOTTOM) else pal.SPAR)
    return P


def plate_region(wear):
    """The shield plate is canvas on its back and top edge, dark iron on the front (under the lining) and at the ends."""

    def region(kind, a=None, b=None):
        return skin(wear) if kind == "side" and (a[0] == b[0] == SHIELD_Y or a[1] == b[1] == PLATE_TOP) else pal.SPAR

    return region


def plate(hp, wear):
    P = TPart("plate", hp)
    solids.box(P, (-SHIELD_HALF, SHIELD_HALF), (SHIELD_Y, SHIELD_Y + SHIELD_THICK), (WALL_Z[0], PLATE_TOP), plate_region(wear))
    return P


def hull(hp, wear):
    P = TPart("hull", hp)
    member_tubes(P, "hull", segs(hp))
    for x in (-states.RAIL_X, states.RAIL_X):
        for y in (-0.30, 0.0, 0.30):
            P.lashing(V(x, y, RAIL_Z), (0, 1, 0), TUBE_R)
    P.markers["anchor_exhaust"] = V(0.28, -0.40, 0.50)
    P.markers["smoke_hull"] = V(0.0, 0.02, 0.44)
    return P


def pod_outline(yc):
    arc = [math.radians(a) for a in range(-90, 91, 30)]
    front = [(yc + POD_HALF_GAP + POD_R * math.cos(a), POD_R + POD_R * math.sin(a)) for a in arc]
    rear = [(yc - POD_HALF_GAP - POD_R * math.cos(a), POD_R + POD_R * math.sin(a)) for a in arc[::-1]]
    return front + rear


def tread_lugs(P, outline, side):
    """High poly only: a rib across the tread band every LUG_PITCH along the outline, half sunk into the surface."""
    for (y0, z0), (y1, z1) in zip(outline, outline[1:] + outline[:1]):
        count = max(1, round(math.hypot(y1 - y0, z1 - z0) / LUG_PITCH))
        for k in range(count):
            t = (k + 0.5) / count
            y, z = lerp(y0, y1, t), lerp(z0, z1, t)
            P.tube(V(side * (POD_X[0] + 0.012), y, z), V(side * (POD_X[1] - 0.012), y, z), LUG_R, pal.SPAR, 6)


def tread_region(wear):
    """The tread band is canvas-wrapped except its ground run, which stays dark iron."""
    return lambda kind, a=None, b=None: skin(wear) if kind == "side" and (a[1] + b[1]) / 2 >= TREAD_WRAP_Z else pal.SPAR


def track(hp, tag, wear):
    side = -1 if tag[1] == "L" else 1
    yc = POD_YC if tag[0] == "F" else -POD_YC
    P = TPart(f"track_{tag}", hp)
    inner, outer = sorted((side * POD_X[0], side * POD_X[1]), key=abs)
    cover = {"start": "inner" if side > 0 else "outer", "end": "outer" if side > 0 else "inner"}
    tread = tread_region(wear)
    x0, x1 = (inner, outer) if side > 0 else (outer, inner)
    solids.extrude_x(P, pod_outline(yc), x0, x1, lambda kind, a=None, b=None: skin(wear) if kind in cover else tread(kind, a, b))
    if hp:
        tread_lugs(P, pod_outline(yc), side)
        for y in (yc - POD_HALF_GAP, yc + POD_HALF_GAP):
            hub = V(outer, y, POD_R)
            P.tube(hub, hub + V(side * 0.016, 0, 0), 0.05, pal.SCORCH if wear == 0 else pal.STEEL, 16)
    return P


def foot_region(wear, side):
    """Canvas on the outer face and the sloped top of the foot, dark iron on the rest."""
    outer = "end" if side > 0 else "start"
    return lambda kind, a=None, b=None: skin(wear) if kind == outer or (kind == "side" and (a[1] + b[1]) / 2 >= FOOT_TOP_Z) else pal.SPAR


def splay(P, side):
    """Turn the foot about the yaw axis through its inner front corner so that its rear end stands further out."""
    pivot = Vector((side * FOOT_HINGE[0], FOOT_HINGE[1], 0.0))
    bmesh.ops.rotate(P.bm, cent=pivot, matrix=Matrix.Rotation(side * math.radians(FOOT_SPLAY_DEGREES), 3, "Z"), verts=P.bm.verts)


def foot(hp, side, wear):
    P = TPart("foot_R" if side > 0 else "foot_L", hp)
    x0, x1 = sorted((side * FOOT_X[0], side * FOOT_X[1]))
    solids.extrude_x(P, list(FOOT_OUTLINE), x0, x1, foot_region(wear, side))
    splay(P, side)
    if side > 0:
        P.markers["anchor_spade_dust"] = V(0.40, -0.72, 0.17)
    return P


def wall(hp, wear):
    """The shield lining: a canvas sheet on the front of the shield plate, bowed forward; its back is dark iron, because the bow opens a gap at its side edges."""
    h, (z0, z1) = SHIELD_HALF, WALL_Z
    y = SHIELD_Y + 2 * SHIELD_THICK
    surface, outward = bowed_patch(V(-h, y, z0), V(h, y, z0), V(-h, y, z1), V(h, y, z1), SHIELD_BOW, V(0, 1, 0))
    P = TPart("shield", hp)
    P.cloth(Cloth(surface, SHIELD_CELLS, pal.CANVAS, outward, span=(2 * h, z1 - z0), rim_region=pal.SPAR, inner_region=pal.SPAR, border_tape=False))
    return P


def roof(hp, wear):
    """The shield roof: a TEAM sheet on the plate's top edge and over the apron rail; its underside is canvas, since low views reach under the eave."""
    h, (z, y1) = SHIELD_HALF, (ROOF_Z, ROOF_END)
    surface, outward = bowed_patch(V(-h, SHIELD_Y, z), V(h, SHIELD_Y, z), V(-h, y1, z), V(h, y1, z), SHIELD_BOW, V(0, 0, 1))
    keep = (lambda i, j: (i, j) in ROOF_STUB) if wear == 0 else None
    rim = pal.SCORCH if wear == 0 else pal.SPAR
    P = TPart("roof", hp)
    P.cloth(Cloth(surface, ROOF_CELLS, pal.TEAM, outward, team=True, keep=keep, span=(2 * h, y1 - SHIELD_Y), rim_region=rim, inner_region=skin(wear), border_tape=False))
    return P


def apron(hp, wear):
    P = TPart("apron", hp, states.APRON_PIVOT)
    half = states.APRON_HALF
    P.tube(V(-half, APRON_Y, APRON_TOP), V(half, APRON_Y, APRON_TOP), TUBE_R, pal.SPAR, segs(hp))
    surface, outward = bowed_patch(V(-half, APRON_Y, APRON_TOP), V(half, APRON_Y, APRON_TOP), V(-half, APRON_Y, APRON_BOTTOM), V(half, APRON_Y, APRON_BOTTOM), APRON_BOW, V(0, 1, 0))
    span = (2 * half, APRON_TOP - APRON_BOTTOM)
    P.cloth(Cloth(surface, states.APRON_CELLS, pal.CANVAS, outward, inner_visible=True, keep=states.cell_kept(wear, "apron"), span=span, relief=slat_relief, border_tape=False))
    return P


def tarp(hp, wear):
    z, half, (y0, y1) = TARP_Z, states.TARP_HALF, states.TARP_Y
    surface, outward = bowed_patch(V(-half, y0, z), V(half, y0, z), V(-half, y1, z), V(half, y1, z), TARP_BOW, V(0, 0, 1))
    P = TPart("tarp", hp)
    P.cloth(Cloth(surface, (2, 2), pal.CANVAS, outward, span=(2 * half, y1 - y0), inner_region=pal.CANVAS, border_tape=False))
    return P


def bin_box(hp, wear):
    P = TPart("bin", hp)
    solids.box(P, BIN_X, BIN_Y, BIN_Z, solids.plain(skin(wear)))
    return P


def bin_lid(hp, wear):
    P = TPart("bin_lid", hp)
    solids.box(P, BIN_X, BIN_Y, LID_Z, solids.plain(skin(wear)))
    return P


def cradle(hp, wear):
    P = TPart("cradle", hp, TRUNNION)
    member_tubes(P, "cradle", segs(hp))
    solids.annulus_y(P, 0.0, BARREL_Z, SLEEVE_Y, SLEEVE_R, 8, pal.SPAR)
    for x in (-states.CRADLE_X, states.CRADLE_X):
        P.lashing(V(x, 0.30, BARREL_Z), (0, 1, 0), TUBE_R)
    P.markers["smoke_cradle"] = V(0.0, TRUNNION[1], 0.73)
    return P


def cheek(hp, side, wear):
    name = "cheek_R" if side > 0 else "cheek_L"
    x = side * CHEEK_X
    surface, outward = bowed_patch(V(x, CHEEK_Y[0], CHEEK_Z[0]), V(x, CHEEK_Y[1], CHEEK_Z[0]), V(x, CHEEK_Y[0], CHEEK_Z[1]), V(x, CHEEK_Y[1], CHEEK_Z[1]), CHEEK_BOW, V(side, 0, 0))
    keep = (lambda i, j: (i, j) in CHEEK_STUB) if wear == 0 else None
    P = TPart(name, hp)
    rim = pal.SCORCH if wear == 0 else pal.SPAR
    P.cloth(Cloth(surface, CHEEK_CELLS, pal.TEAM, outward, team=True, keep=keep, span=(CHEEK_Y[1] - CHEEK_Y[0], CHEEK_Z[1] - CHEEK_Z[0]), rim_region=rim, inner_region=skin(wear), border_tape=False))
    return P


def barrel_region(wear):
    def region(a, b):
        if a[0] >= MUZZLE_FLARE:
            return pal.SPAR
        return skin(wear) if a[0] >= BARREL_WRAP[0] and b[0] <= BARREL_WRAP[1] else pal.STEEL

    return region


def barrel(hp, wear):
    P = TPart("barrel", hp, states.SLEEVE_PIVOT)
    solids.lathe_y(P, BARREL_PROFILE, 0.0, BARREL_Z, 2 * BARREL_SIDES if hp else BARREL_SIDES, barrel_region(wear))
    P.markers["anchor_muzzle"] = V(0.0, MUZZLE_Y + 0.005, BARREL_Z)
    return P


def rest_parts(hp, wear):
    parts = [hull(hp, wear)] + [track(hp, tag, wear) for tag in states.TRACK_TAGS] + [foot(hp, -1, wear), foot(hp, 1, wear)]
    parts += [pedestal(hp, -1, wear), pedestal(hp, 1, wear), plate(hp, wear), wall(hp, wear), roof(hp, wear), apron(hp, wear), tarp(hp, wear), bin_box(hp, wear), bin_lid(hp, wear)]
    parts += [cradle(hp, wear), barrel(hp, wear), cheek(hp, -1, wear), cheek(hp, 1, wear)]
    return [part for part in parts if not states.is_gone(wear, part.name)]


def local_transform(part, wear):
    state = states.STATE[wear]
    degrees = state.get("hinge", {}).get(part.name, 0.0)
    shift = state.get("shift", {}).get(part.name, (0.0, 0.0, 0.0))
    if not degrees and not any(shift):
        return Matrix.Identity(4)
    pivot, axis = states.HINGES.get(part.name, (part.pivot, (1.0, 0.0, 0.0)))
    return hinge_matrix(pivot, axis, degrees, shift)


def effective_transforms(parts, wear):
    by_name = {part.name: part for part in parts}
    chain = parents(wear)
    cache = {}

    def effective(name):
        if name not in cache:
            own = local_transform(by_name[name], wear)
            parent = chain.get(name)
            cache[name] = effective(parent) @ own if parent in by_name else own
        return cache[name]

    return {name: effective(name) for name in by_name}


def harden_team_seams(part):
    """Edges between a TEAM and a non-TEAM face stay sharp, so the bake never averages a TEAM texel with its neighbour's colour."""
    for edge in part.bm.edges:
        if len(edge.link_faces) == 2 and edge.link_faces[0][part.team] != edge.link_faces[1][part.team]:
            edge.smooth = False


def build(hp, wear):
    parts = rest_parts(hp, wear)
    for name, matrix in effective_transforms(parts, wear).items():
        part = next(p for p in parts if p.name == name)
        part.node_matrix = None if matrix == Matrix.Identity(4) else matrix
    for index, part in enumerate(parts):
        part.finish(index)
        harden_team_seams(part)
    anchors = {}
    for part in parts:
        anchors.update(part.markers)
    if not states.STATE[wear].get("smoke"):
        anchors = {name: pos for name, pos in anchors.items() if not name.startswith("smoke_")}
    return parts, anchors


def node_transforms(parts):
    return {part.name: part.node_matrix for part in parts if part.node_matrix is not None}
