"""Tessarine harvester geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns TPart objects (bmesh in world space, +Y forward, tiles) and effect anchors for wear 100 / 60 / 25 /
0 (0 = wreck). Every part is built at rest; damage is the node transform in tess_harvester_states, so a part's pivot, axis
and anchors stay on its joint. Cloth is closed slabs (tess_kit), holes are that state's geometry. Face layers: region,
team, part (see harvester_geo).

Layout, +Y forward: six canvas balloon wheels hung from two side rails on spring arms under a raised belly, a cab hoop with a
bowed shade over an open seat, a hopper hoop carrying a hood (lid and rear panel in one sheet) behind a canvas sling, and a
funnel-rake header on a cross beam. The engine cover and the mud ribbons are canvas too; the tread band and the frame are iron.
"""

import math

import bmesh
from mathutils import Matrix

import tess_harvester_states as states
import tess_palette as pal
from harvester_geo import V, box_pts, lerp, mound, tri_count
from structure_kit import hinge_matrix
from tess_kit import Cloth, TPart, bowed_patch, rotated_box

__all__ = ["ANCHOR_HOSTS", "build", "node_transforms", "parents", "tri_count"]
ANCHOR_HOSTS, parents = states.ANCHOR_HOSTS, states.parents
TUBE_R = 0.075
RAIL_X = 0.30
RAIL_Z = 0.42
POST_TOP = 0.85
WHEEL_HALF = 0.07
ARM_R = 0.045
HOPPER_Y, CAB_Y = -0.56, 0.22
HOOD = ((-0.56, 0.80), (-0.60, 0.83), (-0.66, 0.80), (-0.71, 0.72), (-0.745, 0.64), (-0.765, 0.58))
HOOD_HALF_WIDTH, HOOD_DROOP = 0.385, 0.065
SHADE_Y, SHADE_HALF_WIDTH, SHADE_PEAK = (0.0, 0.46), 0.28, 0.885
SLING_Y = (-0.60, -0.22)
SLING_HALF_WIDTH, SLING_DEPTH, SLING_RIM_Z, SLING_SAG = 0.22, 0.18, 0.56, 0.04
FUNNEL_Y = (0.58, 0.72)
TINE_X = (-0.40, -0.14, 0.14, 0.40)
RIBBONS = {"L1": -0.10, "L2": -0.265, "R1": 0.10, "R2": 0.265}
LOAD_CENTRE, LOAD_BASE_Z, LOAD_RADII = (0.0, -0.38), 0.44, (0.19, 0.155)
LOAD_TOPS = {50: 0.62, 100: 0.78}


def segs(hp):
    return 16 if hp else 8


def frame(hp):
    P = TPart("frame", hp)
    n = segs(hp)
    for x in (-RAIL_X, RAIL_X):
        P.polytube([V(x, -0.76, RAIL_Z), V(x, 0.42, RAIL_Z), V(x, 0.50, 0.55)], TUBE_R, pal.SPAR, n)
        P.tube(V(x, CAB_Y, RAIL_Z), V(x, CAB_Y, POST_TOP), TUBE_R, pal.SPAR, n, caps=(False, True))
    P.tube(V(-RAIL_X, -0.68, RAIL_Z), V(RAIL_X, -0.68, RAIL_Z), TUBE_R, pal.SPAR, n, caps=(False, False))
    for x in (-RAIL_X, RAIL_X):
        for y in (-0.5, -0.1, CAB_Y, 0.42):
            P.lashing(V(x, y, RAIL_Z), (0, 1, 0), TUBE_R)
        P.lashing(V(x, CAB_Y, 0.59), (0, 0, 1), TUBE_R)
    P.markers["anchor_dust_L"] = V(-states.WHEEL_X, -0.77, 0.03)
    P.markers["anchor_dust_R"] = V(states.WHEEL_X, -0.77, 0.03)
    return P


def hopper(hp):
    P = TPart("hopper", hp, states.HINGES["hopper"][0])
    n = segs(hp)
    for x in (-RAIL_X, RAIL_X):
        P.tube(V(x, HOPPER_Y, RAIL_Z), V(x, HOPPER_Y, POST_TOP), TUBE_R, pal.SPAR, n, caps=(False, True))
        P.lashing(V(x, HOPPER_Y, 0.59), (0, 0, 1), TUBE_R)
    P.markers["smoke_hopper"] = V(0.0, -0.34, 0.92)
    return P


def skin(wear):
    """Canvas, or the scorched remnant of it at the wreck (chapter 11 section 5: no untagged cloth survives)."""
    return pal.SCORCH if wear == 0 else pal.CANVAS


def wheel_region(wear):
    """The balloon is skin; only the narrow tread band of the high poly (both ends on the crest) is spar iron."""
    return lambda a, b: pal.SPAR if a[1] == b[1] == states.WHEEL_R else skin(wear)


def wheel_arm(P, side, y):
    """Spring arm from the rail axis down to the hub, inside the inner tyre face."""
    rail = V(side * RAIL_X, y, RAIL_Z)
    hub = V(side * (states.WHEEL_X - WHEEL_HALF + 0.02), y, states.WHEEL_R)
    P.tube(rail, hub, ARM_R, pal.SPAR, 8 if P.hp else 4, caps=(False, False))


def wheel(hp, tag, wear):
    side, y = states.WHEEL_AXLES[tag]
    centre = V(side * states.WHEEL_X, y, states.WHEEL_R)
    P = TPart(f"wheel_{tag}", hp, centre)
    h, R = WHEEL_HALF, states.WHEEL_R
    if hp:
        half = [(h, R - 0.04), (h - 0.014, R - 0.022), (h - 0.034, R - 0.008), (h - 0.06, R)]
        profile = [(side * x, r) for x, r in half + [(-x, r) for x, r in reversed(half)]]
    else:
        profile = [(side * h, R - 0.04), (0.0, R), (-side * h, R - 0.04)]
    P.revolve_x(profile, centre, 32 if hp else 12, wheel_region(wear))
    wheel_arm(P, side, y)
    if hp:
        boss = centre + V(side * h, 0, 0)
        P.tube(boss, boss + V(side * 0.016, 0, 0), 0.07, pal.STEEL, 16)
        for k in range(6):
            angle = k * math.pi / 3
            lug = boss + V(side * 0.016, 0.046 * math.cos(angle), 0.046 * math.sin(angle))
            P.tube(lug, lug + V(side * 0.01, 0, 0), 0.009, pal.STEEL, 6)
    return P


def surface_point(profile, v):
    k = min(int(v * (len(profile) - 1)), len(profile) - 2)
    t = v * (len(profile) - 1) - k
    return lerp(profile[k][0], profile[k + 1][0], t), lerp(profile[k][1], profile[k + 1][1], t)


def trough(y_range, half_width, depth, rim_z, sag):
    """Half-ellipse hammock open at the top; half_width, depth and rim_z are functions of v along Y."""

    def surface(u, v):
        phi = math.pi * u
        belly = depth(v) * math.sin(phi) + sag * 4 * v * (1 - v) * math.sin(phi)
        return V(half_width(v) * math.cos(phi), lerp(y_range[0], y_range[1], v), rim_z(v) - belly)

    def outward(u, v):
        phi = math.pi * u
        return V(math.cos(phi) / max(half_width(v), 1e-6), 0.0, -math.sin(phi) / max(depth(v), 1e-6))

    return surface, outward


def sling(hp, wear):
    P = TPart("sling", hp, states.SLING_PIVOT)
    surface, outward = trough(SLING_Y, lambda v: SLING_HALF_WIDTH, lambda v: SLING_DEPTH, lambda v: SLING_RIM_Z, SLING_SAG)
    P.cloth(Cloth(surface, (5, 2), pal.CANVAS, outward, inner_visible=True, keep=states.cell_kept(wear, "sling"), span=(1.1, 0.38)))
    return P


def stub_tie(P, sides, x0, x1, y0, y1, z0, z1):
    """Wreck only: a cord tie from a scorched stub to the post beside it, so the stub hangs from a tube (x0..x1 on the +X side)."""
    for side in sides:
        near, far = sorted((side * x0, side * x1))
        P.box(box_pts(near, far, y0, y1, z0, z1), pal.CORD, drop=())


def flap(hp, side, wear):
    name = "flap_R" if side > 0 else "flap_L"
    P = TPart(name, hp, (side * 0.232, -0.30, 0.59))
    surface, outward = bowed_patch(V(side * 0.232, -0.45, 0.59), V(side * 0.232, -0.15, 0.59), V(side * 0.47, -0.45, 0.56), V(side * 0.47, -0.15, 0.56), -0.02, V(side * 0.3, 0, 0.95))
    P.cloth(Cloth(surface, (3, 2), pal.CANVAS, outward, team=True, keep=states.cell_kept(wear, name), span=(0.30, 0.22)))
    if wear == 0:
        stub_tie(P, (side,), 0.23, 0.27, -0.55, -0.43, 0.54, 0.60)
    return P


def lid(hp, wear):
    P = TPart("lid", hp, states.HINGES["lid"][0])

    def surface(u, v):
        y, z = surface_point(HOOD, v)
        return V(-HOOD_HALF_WIDTH + 2 * HOOD_HALF_WIDTH * u, y, z - HOOD_DROOP * (2 * u - 1) ** 2)

    P.cloth(Cloth(surface, (3, 3), pal.CANVAS, lambda u, v: V(0, -0.3, 1), team=True, keep=states.cell_kept(wear, "lid"), span=(0.78, 0.36), team_cells=lambda i, j: i == 1 and j < 2))
    if wear == 0:
        stub_tie(P, (-1, 1), 0.12, 0.27, -0.60, -0.54, 0.74, 0.79)
    return P


def shade(hp, wear):
    P = TPart("cab_shade", hp, states.HINGES["cab_shade"][0])

    def surface(u, v):
        return V(-SHADE_HALF_WIDTH + 2 * SHADE_HALF_WIDTH * u, lerp(SHADE_Y[0], SHADE_Y[1], v), SHADE_PEAK - 0.075 * (2 * v - 1) ** 2 - 0.03 * (2 * u - 1) ** 2)

    P.cloth(Cloth(surface, (4, 3), pal.CANVAS, lambda u, v: V(0, 0, 1), team=True, keep=states.cell_kept(wear, "shade"), span=(0.56, 0.46), team_cells=lambda i, j: i in (1, 2) and j < 2))
    if wear == 0:
        stub_tie(P, (-1, 1), 0.12, 0.27, 0.19, 0.25, 0.80, 0.85)
    return P


def cab(hp, wear):
    P = TPart("cab", hp)
    surface, outward = bowed_patch(V(-0.30, -0.18, 0.435), V(0.30, -0.18, 0.435), V(-0.30, 0.46, 0.435), V(0.30, 0.46, 0.435), -0.03, V(0, 0, 1))
    P.cloth(Cloth(surface, (2, 2), pal.CANVAS, outward, keep=states.cell_kept(wear, "floor"), span=(0.6, 0.64)))
    P.box(box_pts(-0.24, -0.02, 0.105, 0.30, 0.39, 0.50), pal.CANVAS)
    P.box(box_pts(-0.24, -0.02, 0.105, 0.145, 0.50, 0.64), pal.CANVAS)
    return P


def engine(hp, wear):
    P = TPart("engine", hp)
    P.box(box_pts(0.075, 0.225, 0.30, 0.40, 0.40, 0.54), skin(wear))
    P.tube(V(0.15, 0.33, 0.54), V(0.15, 0.33, 0.72), TUBE_R, pal.STEEL, segs(hp), caps=(False, True))
    P.lashing(V(0.15, 0.33, 0.64), (0, 0, 1), TUBE_R)
    P.markers["anchor_exhaust"] = V(0.15, 0.33, 0.73)
    P.markers["smoke_engine"] = V(0.0, 0.33, 0.62)
    return P


def ribbon(hp, tag):
    P = TPart(f"ribbon_{tag}", hp)
    x = RIBBONS[tag]
    P.box(box_pts(x - 0.075, x + 0.075, -0.755, -0.715, 0.20, 0.585), pal.CANVAS, drop=())
    return P


def header(hp, wear):
    P = TPart("header", hp, states.HINGES["header"][0])
    P.tube(V(-0.44, 0.50, 0.55), V(0.44, 0.50, 0.55), TUBE_R, skin(wear), segs(hp))
    for x in (-0.30, 0.30):
        P.lashing(V(x, 0.50, 0.55), (1, 0, 0), TUBE_R)
    surface, outward = trough(FUNNEL_Y, lambda v: 0.40 + 0.12 * v, lambda v: 0.16 + 0.14 * v, lambda v: 0.58 - 0.04 * v, 0.0)
    P.cloth(Cloth(surface, (5, 2), skin(wear), outward, inner_visible=True, keep=states.cell_kept(wear, "funnel"), span=(1.0, 0.14)))
    P.markers["anchor_intake"] = V(0.0, 0.80, 0.34)
    return P


def tines(hp):
    P = TPart("tines", hp, states.HINGES["header"][0])
    for x in TINE_X:
        lip = 0.54 - 0.30 * math.sqrt(1 - (x / 0.52) ** 2)
        root = V(x, 0.645, lip + 0.05)
        P.box(rotated_box(box_pts(x - 0.075, x + 0.075, 0.645, 0.785, root.z - 0.025, root.z + 0.025), root, -12), pal.STEEL, drop=())
    return P


def load_stage(hp, stage):
    P = TPart(f"load_{stage}", hp, (LOAD_CENTRE[0], LOAD_CENTRE[1], LOAD_BASE_Z))
    faces = mound(P, *LOAD_CENTRE, *LOAD_RADII, LOAD_BASE_Z, LOAD_TOPS[stage], 24 if hp else 8, 6 if hp else 3, stage)
    bmesh.ops.delete(P.bm, geom=[faces[-1]], context="FACES_ONLY")
    return P


def rest_parts(hp, wear):
    parts = [frame(hp), hopper(hp), header(hp, wear), tines(hp)]
    parts += [wheel(hp, tag, wear) for tag in states.WHEEL_AXLES]
    parts += [sling(hp, wear), flap(hp, -1, wear), flap(hp, 1, wear), lid(hp, wear), shade(hp, wear), cab(hp, wear), engine(hp, wear)]
    parts += [ribbon(hp, tag) for tag in RIBBONS]
    parts += [load_stage(hp, 50), load_stage(hp, 100)]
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


def build(hp, wear):
    parts = rest_parts(hp, wear)
    for name, matrix in effective_transforms(parts, wear).items():
        part = next(p for p in parts if p.name == name)
        part.node_matrix = None if matrix == Matrix.Identity(4) else matrix
    for index, part in enumerate(parts):
        part.finish(index)
    anchors = {}
    for part in parts:
        anchors.update(part.markers)
    if not states.STATE[wear].get("smoke"):
        anchors = {name: pos for name, pos in anchors.items() if not name.startswith("smoke_")}
    return parts, anchors


def node_transforms(parts):
    return {part.name: part.node_matrix for part in parts if part.node_matrix is not None}
