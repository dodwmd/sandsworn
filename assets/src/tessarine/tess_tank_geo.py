"""Tessarine medium tank geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns TPart objects (bmesh in world space, +Y forward, tiles) and effect anchors for wear 100 / 60 / 25 / 0
(0 = wreck). Every part is built at rest; damage is the node transform in tess_tank_states, so a part's pivot, axis and anchors
stay on its joint. Cloth is closed slabs (tess_kit), holes and wreck stubs are that state's geometry.

Layout, +Y forward: a rectangular tube frame (two rails, two cross tubes) lifted 0.235 above the sand, carried by four small
open bogies (two balloon wheels under a tread band, canvas wheel covers outside). The frame is hung with overlapping steel
scale (front plate, scale row), short canvas side skirts, two TEAM hatch covers and two bedrolls, and holds a dark collar under
the turret. The turret is a dark drum with a top flange that turns about its vertical axis on that collar and carries everything above it: four
canopy posts seated on the flange, a bowed canvas canopy open at the back with a raked TEAM panel, a rear cloth that trails over the engine deck, two
TEAM stowage bags on the canopy flaps and a long barrel that slides through a sleeve ring. Nothing on the turret comes within
0.01 tile of a hull part at any turn angle, so it sweeps the full circle.
"""

import math

from mathutils import Matrix

import tess_palette as pal
import tess_tank_solids as solids
import tess_tank_states as states
from harvester_geo import V, lerp, tri_count
from structure_kit import hinge_matrix
from tess_kit import Cloth, TPart, bowed_patch

__all__ = ["ANCHOR_HOSTS", "build", "node_transforms", "parents", "tri_count"]
ANCHOR_HOSTS, parents = states.ANCHOR_HOSTS, states.parents
TUBE_R = states.TUBE_R
RAIL_X, RAIL_Y, RAIL_Z = states.RAIL_X, states.RAIL_Y, states.RAIL_Z
RAIL_TOP = RAIL_Z + TUBE_R
POD_R, POD_HALF_GAP, POD_YC = states.POD_R, 0.07, 0.445
POD_X = (0.355, 0.499)
LUG_PITCH, LUG_R = 0.045, 0.011
DRUM_CENTRE, DRUM_R, DRUM_Z = states.DRUM_CENTRE, states.DRUM_R, states.DRUM_Z
RACE_R, RACE_GAP = 0.25, 0.005
SLEEVE_Y, SLEEVE_R = (0.24, 0.30), (0.056, 0.095)
BARREL_Z = states.BARREL_Z
BARREL_PROFILE = ((0.10, 0.06), (0.22, 0.06), (0.24, 0.048), (0.85, 0.048), (0.87, 0.06), (1.14, 0.06))
MUZZLE_Y = 1.14
BARREL_WRAP = (0.24, 0.85)
ROOF_Y, ROOF_HALF, ROOF_EDGE_Z, ROOF_BOW = (-0.15, 0.27), 0.30, 0.58, 0.06
ROOF_CELLS, ROOF_TEAM = (4, 4), {(1, 0), (2, 0), (1, 1), (2, 1), (1, 2), (2, 2)}
STUB_DROP = 0.18
ROOF_STUB = {(1, 1), (2, 1)}
TAIL_Y, TAIL_END_Z, TAIL_CELLS = (-0.158, -0.62), 0.51, (4, 2)
FLAP_Z, FLAP_BOW = (0.565, 0.50), 0.045
PLATE_Y, PLATE_HALF, PLATE_BOW = 0.625, 0.31, 0.06
PLATE_ROWS = {"plate_front": (RAIL_TOP, 0.295), "scale_row": (0.295, 0.205)}
SKIRTS = {"skirt_L1": (-1, 0.05, 0.52, 0.05), "skirt_L2": (-1, -0.36, -0.02, 0.04), "skirt_R1": (1, 0.05, 0.52, 0.05), "skirt_R2": (1, -0.36, -0.02, 0.04)}
SKIRT_Z = (RAIL_TOP, 0.275)
SKIRT_X = 0.43
HATCH_X, HATCH_Y, HATCH_Z, HATCH_BOW, HATCH_CELLS = (0.05, 0.31), (0.405, 0.58), 0.39, 0.03, (2, 2)
HATCH_STUB, HATCH_STUB_DROP = {(1, 0)}, 0.01
BAG_CENTRE, BAG_HALF, BAG_Z = (0.405, -0.10), (0.095, 0.14), 0.47
BAG_STUB_CENTRE, BAG_STUB_HALF, BAG_STUB_Z = (0.27, -0.05), (0.07, 0.10), 0.43
BAG_PROFILE = ((0.0, 1.0), (0.03, 1.0), (0.105, 0.95), (0.15, 0.5))
BAG_STUB = ((0.0, 1.0), (0.03, 1.0), (0.055, 0.75))
BEDROLL_X, BEDROLL_Y, BEDROLL_Z = 0.41, (-0.60, -0.46), 0.385
SHEDS = {"plate_front": 3, "scale_row": 3, "skirt": 2}


def segs(hp):
    return 16 if hp else 8


def skin(wear):
    """Canvas, or the scorched remnant of it at the wreck (chapter 11 section 5: no untagged cloth survives)."""
    return pal.SCORCH if wear == 0 else pal.CANVAS


def scale_relief(rows):
    """Overlapping scale rows: each row lifts toward its lower hem, as heights along the skin normal (high poly only)."""

    def relief(u, v):
        return 0.012 * (1.0 - (v * rows) % 1.0) - 0.006

    return relief


def member_tubes(P, node, segs):
    for host, start, end, radius in states.MEMBERS.values():
        if host == node:
            P.tube(V(*start), V(*end), radius, pal.SPAR, segs)


def turret_race(P, hp, wear):
    """The hull's seat under the turret drum, a fixed collar one gap below the drum's underside in the state's own turret drop."""
    drop = states.STATE[wear].get("shift", {}).get("turret", (0.0, 0.0, 0.0))[2]
    solids.prism_z(P, DRUM_CENTRE, RACE_R, RAIL_Z, DRUM_Z[0] + drop - RACE_GAP, 20 if hp else 10, lambda kind: pal.SPAR)


def hull(hp, wear):
    P = TPart("hull", hp)
    member_tubes(P, "hull", segs(hp))
    for x in (-RAIL_X, RAIL_X):
        for y in (-0.36, 0.0, 0.36):
            P.lashing(V(x, y, RAIL_Z), (0, 1, 0), TUBE_R)
    turret_race(P, hp, wear)
    P.markers["anchor_exhaust_L"] = V(-0.20, -0.60, 0.44)
    P.markers["anchor_exhaust_R"] = V(0.20, -0.60, 0.44)
    P.markers["smoke_engine"] = V(0.0, -0.40, 0.43)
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


def track(hp, tag, wear):
    side = -1 if tag[1] == "L" else 1
    yc = POD_YC if tag[0] == "F" else -POD_YC
    P = TPart(f"track_{tag}", hp)
    inner, outer = sorted((side * POD_X[0], side * POD_X[1]), key=abs)
    regions = {"side": pal.SPAR, "inner": skin(wear), "outer": skin(wear)}
    x0, x1 = (inner, outer) if side > 0 else (outer, inner)
    kinds = {"start": "inner" if side > 0 else "outer", "end": "outer" if side > 0 else "inner", "side": "side"}
    solids.extrude_x(P, pod_outline(yc), x0, x1, lambda kind: regions[kinds[kind]])
    if hp:
        tread_lugs(P, pod_outline(yc), side)
        for y in (yc - POD_HALF_GAP, yc + POD_HALF_GAP):
            hub = V(outer, y, POD_R)
            P.tube(hub, hub + V(side * 0.016, 0, 0), 0.05, pal.SCORCH if wear == 0 else pal.STEEL, 16)
    if tag == "BL":
        P.markers["anchor_dust_L"] = V(-0.42, -0.655, 0.02)
        P.markers["smoke_track"] = V(-0.42, -0.455, 0.29)
    if tag == "BR":
        P.markers["anchor_dust_R"] = V(0.42, -0.655, 0.02)
    return P


def plate_region(name, wear):
    if wear == 0 or name == "plate_front":
        return pal.SCORCH if wear == 0 else pal.SPAR
    return pal.STEEL


def plate(hp, name, wear):
    top, bottom = PLATE_ROWS[name]
    corners = [V(-PLATE_HALF, PLATE_Y, top), V(PLATE_HALF, PLATE_Y, top), V(-PLATE_HALF, PLATE_Y, bottom), V(PLATE_HALF, PLATE_Y, bottom)]
    surface, outward = bowed_patch(*corners, PLATE_BOW, V(0, 1, 0))
    P = TPart(name, hp)
    P.cloth(Cloth(surface, (3, 1), plate_region(name, wear), outward, span=(2 * PLATE_HALF, top - bottom), relief=scale_relief(SHEDS[name]), inner_region=plate_region(name, wear)))
    return P


def skirt(hp, name):
    side, y0, y1, bow = SKIRTS[name]
    x = side * SKIRT_X
    corners = [V(x, y0, SKIRT_Z[0]), V(x, y1, SKIRT_Z[0]), V(x, y0, SKIRT_Z[1]), V(x, y1, SKIRT_Z[1])]
    surface, outward = bowed_patch(*corners, bow, V(side, 0, 0))
    P = TPart(name, hp)
    P.cloth(Cloth(surface, (3, 1), pal.CANVAS, outward, span=(y1 - y0, SKIRT_Z[0] - SKIRT_Z[1]), relief=scale_relief(SHEDS["skirt"]), inner_region=pal.CANVAS, border_tape=False))
    return P


def hatch(hp, side, wear):
    name = "hatch_cmd" if side > 0 else "hatch_ldr"
    x0, x1 = (side * HATCH_X[0], side * HATCH_X[1])
    z = HATCH_Z - (HATCH_STUB_DROP if wear == 0 else 0.0)
    surface, outward = bowed_patch(V(x0, HATCH_Y[0], z), V(x1, HATCH_Y[0], z), V(x0, HATCH_Y[1], z), V(x1, HATCH_Y[1], z), HATCH_BOW, V(0, 0, 1))
    keep = (lambda i, j: (i, j) in HATCH_STUB) if wear == 0 else None
    P = TPart(name, hp)
    P.cloth(Cloth(surface, HATCH_CELLS, pal.TEAM, outward, team=True, keep=keep, span=(HATCH_X[1] - HATCH_X[0], HATCH_Y[1] - HATCH_Y[0]), rim_region=pal.SCORCH if wear == 0 else pal.SALT, inner_region=pal.SPAR))
    return P


def bedroll(hp, side):
    P = TPart("bedroll_R" if side > 0 else "bedroll_L", hp)
    a, b = V(side * BEDROLL_X, BEDROLL_Y[0], BEDROLL_Z), V(side * BEDROLL_X, BEDROLL_Y[1], BEDROLL_Z)
    P.tube(a, b, TUBE_R, pal.CANVAS, 6 if not hp else 12)
    for y in (-0.56, -0.50):
        P.lashing(V(side * BEDROLL_X, y, BEDROLL_Z), (0, 1, 0), TUBE_R)
    return P


def turret(hp, wear):
    P = TPart("turret", hp, (DRUM_CENTRE[0], DRUM_CENTRE[1], DRUM_Z[0]))
    covered = {"side": pal.SPAR, "top": pal.HIDDEN, "bottom": pal.SPAR}
    solids.prism_z(P, DRUM_CENTRE, DRUM_R, DRUM_Z[0], DRUM_Z[1], 10 if not hp else 20, lambda kind: covered[kind])
    flange = {"side": pal.SPAR, "top": skin(wear), "bottom": pal.HIDDEN}
    solids.prism_z(P, DRUM_CENTRE, states.FLANGE_R, *states.FLANGE_Z, states.FLANGE_SEGS * (2 if hp else 1), lambda kind: flange[kind])
    solids.annulus_y(P, 0.0, BARREL_Z, SLEEVE_Y, SLEEVE_R, 8, pal.SPAR)
    member_tubes(P, "turret", segs(hp))
    P.markers["smoke_turret"] = V(0.0, 0.05, 0.67)
    return P


def roof_surface(drop):
    def surface(u, v):
        return V(-ROOF_HALF + 2 * ROOF_HALF * u, lerp(ROOF_Y[0], ROOF_Y[1], v), ROOF_EDGE_Z - drop + ROOF_BOW * 4 * u * (1 - u))

    return surface


def roof(hp, wear):
    P = TPart("roof", hp)
    drop = STUB_DROP if wear == 0 else 0.0
    keep = (lambda i, j: (i, j) in ROOF_STUB) if wear == 0 else None
    span = (2 * ROOF_HALF, ROOF_Y[1] - ROOF_Y[0])
    P.cloth(Cloth(roof_surface(drop), ROOF_CELLS, skin(wear), lambda u, v: V(0, 0, 1), team=True, keep=keep, span=span, team_cells=lambda i, j: (i, j) in ROOF_TEAM, border_tape=False, inner_region=skin(wear)))
    return P


def flap(hp, side):
    P = TPart("flap_R" if side > 0 else "flap_L", hp)
    x0, x1 = side * ROOF_HALF, side * (ROOF_HALF - 0.005)
    corners = [V(x0, ROOF_Y[0], FLAP_Z[0]), V(x0, ROOF_Y[1], FLAP_Z[0]), V(x1, ROOF_Y[0], FLAP_Z[1]), V(x1, ROOF_Y[1], FLAP_Z[1])]
    surface, outward = bowed_patch(*corners, FLAP_BOW, V(side, 0, 0))
    P.cloth(Cloth(surface, (3, 1), pal.CANVAS, outward, inner_visible=True, span=(ROOF_Y[1] - ROOF_Y[0], FLAP_Z[0] - FLAP_Z[1]), border_tape=False))
    return P


def rear_cloth(hp, wear):
    P = TPart("rear_cloth", hp, states.HINGES["rear_cloth"][0])

    def surface(u, v):
        edge = lerp(ROOF_EDGE_Z, TAIL_END_Z, v)
        return V(-ROOF_HALF + 2 * ROOF_HALF * u, lerp(TAIL_Y[0], TAIL_Y[1], v), edge + ROOF_BOW * 4 * u * (1 - u))

    span = (2 * ROOF_HALF, TAIL_Y[0] - TAIL_Y[1])
    P.cloth(Cloth(surface, TAIL_CELLS, pal.CANVAS, lambda u, v: V(0, 0, 1), keep=states.cell_kept(wear, "rear_cloth"), span=span, border_tape=False, inner_region=pal.CANVAS))
    return P


def barrel_region(wear):
    def region(a, b):
        if a[0] >= 0.87:
            return pal.SPAR
        return skin(wear) if a[0] >= BARREL_WRAP[0] and b[0] <= BARREL_WRAP[1] else pal.STEEL

    return region


def barrel(hp, wear):
    P = TPart("barrel", hp, states.HINGES["barrel"][0])
    solids.lathe_y(P, BARREL_PROFILE, 0.0, BARREL_Z, 8, barrel_region(wear))
    P.markers["anchor_muzzle"] = V(0.0, MUZZLE_Y + 0.005, BARREL_Z)
    return P


def stowage(hp, side, wear):
    P = TPart("stowage_R" if side > 0 else "stowage_L", hp)
    stub = wear == 0
    x, y = BAG_STUB_CENTRE if stub else BAG_CENTRE
    profile = BAG_STUB if stub else BAG_PROFILE
    bands = [(pal.CORD, False)] + [(pal.TEAM, True)] * (len(profile) - 2)
    inward = 0 if stub else -side
    solids.bag(P, (side * x, y, BAG_STUB_Z if stub else BAG_Z), BAG_STUB_HALF if stub else BAG_HALF, profile, bands, (pal.SPAR, pal.CORD), inward, pal.CORD)
    return P


def rest_parts(hp, wear):
    parts = [hull(hp, wear)] + [track(hp, tag, wear) for tag in states.TRACK_TAGS]
    parts += [plate(hp, name, wear) for name in PLATE_ROWS] + [skirt(hp, name) for name in SKIRTS]
    parts += [hatch(hp, 1, wear), hatch(hp, -1, wear), bedroll(hp, 1), bedroll(hp, -1)]
    parts += [turret(hp, wear), roof(hp, wear), flap(hp, -1), flap(hp, 1), rear_cloth(hp, wear), barrel(hp, wear), stowage(hp, -1, wear), stowage(hp, 1, wear)]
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
