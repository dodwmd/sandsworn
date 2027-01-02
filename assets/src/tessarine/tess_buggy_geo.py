"""Tessarine scout buggy geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns TPart objects (bmesh in world space, +Y forward, tiles) and effect anchors for wear 100 / 60 / 25 /
0 (0 = wreck). Every part is built at rest; damage is the node transform in tess_buggy_states, so a part's pivot, axis and
anchors stay on its joint. Cloth is closed slabs (tess_kit), holes are that state's geometry. Face layers: region, team, part.

Layout, +Y forward: two side rails and two cross tubes carry an open cage; four thin balloon wheels of canvas hang from spring
arms beside the rails. A roll hoop carries a raked kite sail (TEAM) behind it and a sage visor hinged on its top bar in front of
it. The gun stands on a post ahead of the seat, behind a TEAM bonnet cloth; two TEAM door cloths hang raked from the rails, a
canvas-jacketed spare tank lies on the rear tube. Mud ribbons and the seat are canvas; the frame is spar iron.
"""

import math

from mathutils import Matrix

import tess_buggy_states as states
import tess_palette as pal
from harvester_geo import V, box_pts, lerp, tri_count
from structure_kit import hinge_matrix
from tess_kit import Cloth, SlabBuilder, TPart, bowed_patch

__all__ = ["ANCHOR_HOSTS", "build", "node_transforms", "parents", "tri_count"]
ANCHOR_HOSTS, parents = states.ANCHOR_HOSTS, states.parents
TUBE_R = 0.075
RAIL_X, RAIL_Z = 0.165, 0.30
HOOP_X = 0.13
RAIL_Y = (-0.41, 0.49)
FRONT_BEAM_Y, REAR_BEAM_Y = 0.30, -0.41
HOOP_Y, HOOP_TOP = -0.13, 0.47
HEM_OFFSET = 0.03
POST_TOP = 0.45
GUN_Z, BARREL_R, GUN_Y = 0.51, 0.03, (0.30, 0.48)
WHEEL_HALF, ARM_R = 0.045, 0.04
SAIL_HALF, SAIL_END = (0.33, 0.14), -0.31
VISOR_TIP_Y, VISOR_HALF = 0.195, 0.085
BONNET_Y, BONNET_HALF = (0.385, 0.49), 0.165
DOOR_Y = 0.125
TAPE_BORDER = 0.011


class TapedSlab(SlabBuilder):
    """A canvas slab whose salt seam tape is the narrow free border and the canvas side of a TEAM seam (chapter 11 section 3); the sage visor is untaped."""

    def hem_region(self, i, j, region):
        spec = self.spec
        if not self.part.hp or region == pal.TEAM or spec.region != pal.CANVAS:
            return region
        u, v = (i + 0.5) / self.nu, (j + 0.5) / self.nv
        edge = min(u * spec.span[0], (1 - u) * spec.span[0], v * spec.span[1], (1 - v) * spec.span[1])
        return pal.SALT if edge < TAPE_BORDER or self.beside_team(i, j) else region


class BuggyPart(TPart):
    def cloth(self, spec):
        TapedSlab(self, spec).build()


def segs(hp):
    return 16 if hp else 8


def skin(wear):
    """Canvas, or the scorched remnant of it at the wreck (chapter 11 section 5: no untagged cloth survives)."""
    return pal.SCORCH if wear == 0 else pal.CANVAS


def body(hp):
    P = BuggyPart("body", hp)
    n = segs(hp)
    for x in (-RAIL_X, RAIL_X):
        P.tube(V(x, RAIL_Y[0], RAIL_Z), V(x, RAIL_Y[1], RAIL_Z), TUBE_R, pal.SPAR, n)
    P.tube(V(-RAIL_X, FRONT_BEAM_Y, RAIL_Z), V(RAIL_X, FRONT_BEAM_Y, RAIL_Z), TUBE_R, pal.SPAR, n, caps=(False, False))
    P.tube(V(-RAIL_X, REAR_BEAM_Y, RAIL_Z), V(RAIL_X, REAR_BEAM_Y, RAIL_Z), TUBE_R, pal.SPAR, n)
    for x in (-RAIL_X, RAIL_X):
        for y in (-0.25, 0.20):
            P.lashing(V(x, y, RAIL_Z), (0, 1, 0), TUBE_R)
    P.markers["anchor_dust_L"] = V(-states.WHEEL_X, -0.50, 0.03)
    P.markers["anchor_dust_R"] = V(states.WHEEL_X, -0.50, 0.03)
    P.markers["smoke_engine"] = V(0.10, 0.43, 0.44)
    return P


def wheel_region(wear):
    """The balloon is skin; only the narrow tread band of the high poly (both ends on the crest) is spar iron."""
    return lambda a, b: pal.SPAR if a[1] == b[1] == states.WHEEL_R else skin(wear)


def wheel_arm(P, side, y):
    """Spring arm from inside the rail down to the hub, ending on the inner tyre face."""
    start = V(side * RAIL_X, y, RAIL_Z - 0.01)
    hub = V(side * (states.WHEEL_X - WHEEL_HALF), y, states.WHEEL_R)
    P.tube(start, hub, ARM_R, pal.SPAR, 8 if P.hp else 4, caps=(False, True))


def wheel(hp, tag, wear):
    side, y = states.WHEEL_AXLES[tag]
    centre = V(side * states.WHEEL_X, y, states.WHEEL_R)
    P = BuggyPart(f"wheel_{tag}", hp, centre)
    h, R = WHEEL_HALF, states.WHEEL_R
    if hp:
        half = [(h, R - 0.04), (h - 0.012, R - 0.02), (h - 0.028, R - 0.007), (h - 0.045, R)]
        profile = [(side * x, r) for x, r in half + [(-x, r) for x, r in reversed(half)]]
    else:
        profile = [(side * h, R - 0.04), (0.0, R), (-side * h, R - 0.04)]
    P.revolve_x(profile, centre, 32 if hp else 12, wheel_region(wear))
    wheel_arm(P, side, y)
    if hp:
        boss = centre + V(side * h, 0, 0)
        P.tube(boss, boss + V(side * 0.014, 0, 0), 0.06, pal.STEEL, 16)
        for k in range(6):
            angle = k * math.pi / 3
            lug = boss + V(side * 0.014, 0.04 * math.cos(angle), 0.04 * math.sin(angle))
            P.tube(lug, lug + V(side * 0.01, 0, 0), 0.008, pal.STEEL, 6)
    return P


def hoop(hp):
    P = BuggyPart("hoop", hp, states.HINGES["hoop"][0])
    n = segs(hp)
    base, y = RAIL_Z, HOOP_Y
    P.polytube([V(-HOOP_X, y, base), V(-HOOP_X, y, HOOP_TOP), V(HOOP_X, y, HOOP_TOP), V(HOOP_X, y, base)], TUBE_R, pal.SPAR, n, (False, False))
    for x in (-HOOP_X, HOOP_X):
        P.lashing(V(x, y, HOOP_TOP), (1, 0, 0), TUBE_R)
    return P


def sail_surface(u, v):
    half = lerp(SAIL_HALF[0], SAIL_HALF[1], v)
    centre_lift = 0.02 * 4 * u * (1 - u)
    return V((2 * u - 1) * half, lerp(HOOP_Y - HEM_OFFSET, SAIL_END, v), HOOP_TOP + 0.03 - 0.07 * v + centre_lift)


def cap_shade(hp, wear):
    P = BuggyPart("cap_shade", hp, states.HINGES["hoop"][0])
    P.cloth(Cloth(sail_surface, (5, 4), skin(wear), lambda u, v: V(0, -0.2, 1), team=True, keep=states.cell_kept(wear, "sail"), span=(0.42, 0.24), team_cells=states.team_cell("sail")))
    return P


def visor_surface(u, v):
    drop = 0.03 * v + 0.012 * (2 * u - 1) ** 2
    return V((2 * u - 1) * VISOR_HALF, lerp(HOOP_Y + HEM_OFFSET, VISOR_TIP_Y, v), HOOP_TOP - 0.015 - drop)


def visor(hp, wear):
    P = BuggyPart("visor", hp, states.HINGES["visor"][0])
    P.cloth(Cloth(visor_surface, (4, 3), pal.SAGE, lambda u, v: V(0, 0.2, 1), inner_visible=True, keep=states.cell_kept(wear, "visor"), span=(0.44, 0.30)))
    return P


def post(hp):
    P = BuggyPart("post", hp, states.HINGES["post"][0])
    P.tube(V(0, FRONT_BEAM_Y, RAIL_Z), V(0, FRONT_BEAM_Y, POST_TOP), TUBE_R, pal.SPAR, segs(hp), caps=(False, True))
    return P


def gun(hp):
    P = BuggyPart("gun", hp, states.HINGES["gun"][0])
    P.box(box_pts(-0.05, 0.05, FRONT_BEAM_Y - 0.035, FRONT_BEAM_Y + 0.035, POST_TOP - 0.005, GUN_Z + 0.03), pal.STEEL, drop=())
    P.tube(V(0, FRONT_BEAM_Y, GUN_Z), V(0, GUN_Y[1], GUN_Z), BARREL_R, pal.STEEL, 8 if hp else 6)
    P.markers["anchor_muzzle"] = V(0, GUN_Y[1] + 0.005, GUN_Z)
    return P


def rack(hp):
    P = BuggyPart("rack", hp)
    P.tube(V(-0.15, REAR_BEAM_Y, RAIL_Z + 0.15), V(0.15, REAR_BEAM_Y, RAIL_Z + 0.15), TUBE_R, pal.CANVAS, 8)
    for x in (-0.13, 0.13):
        P.lashing(V(x, REAR_BEAM_Y, RAIL_Z + 0.15), (1, 0, 0), TUBE_R)
    return P


def bonnet(hp, wear):
    P = BuggyPart("bonnet", hp)
    corners = (V(-BONNET_HALF, BONNET_Y[0], 0.385), V(BONNET_HALF, BONNET_Y[0], 0.385), V(-BONNET_HALF, BONNET_Y[1], 0.385), V(BONNET_HALF, BONNET_Y[1], 0.385))
    surface, outward = bowed_patch(*corners, 0.02, V(0, 0, 1))
    P.cloth(Cloth(surface, (3, 2), skin(wear), outward, team=True, keep=states.cell_kept(wear, "bonnet"), span=(0.33, 0.105), team_cells=states.team_cell("bonnet")))
    return P


def door(hp, side, wear):
    name = "door_R" if side > 0 else "door_L"
    P = BuggyPart(name, hp)
    corners = (V(side * 0.236, -DOOR_Y, 0.35), V(side * 0.345, -DOOR_Y, 0.27), V(side * 0.236, DOOR_Y, 0.35), V(side * 0.345, DOOR_Y, 0.27))
    surface, outward = bowed_patch(*corners, 0.02, V(side * 0.6, 0, 0.8))
    P.cloth(Cloth(surface, (3, 2), skin(wear), outward, team=True, keep=states.cell_kept(wear, name), span=(0.13, 0.25), team_cells=states.team_cell(name)))
    return P


def seat(hp, wear):
    P = BuggyPart("seat", hp)
    P.box(box_pts(-0.085, 0.085, -0.02, 0.08, 0.27, 0.315), pal.CANVAS, drop=())
    P.box(box_pts(-0.085, 0.085, -0.03, 0.01, 0.27, 0.355), pal.CANVAS, drop=())
    return P


def floor(hp, wear):
    P = BuggyPart("floor", hp)
    surface, outward = bowed_patch(V(-0.095, -0.33, 0.31), V(0.095, -0.33, 0.31), V(-0.095, 0.23, 0.31), V(0.095, 0.23, 0.31), -0.03, V(0, 0, 1))
    P.cloth(Cloth(surface, (2, 3), pal.CANVAS, outward, keep=states.cell_kept(wear, "floor"), span=(0.19, 0.56)))
    return P


def ribbon(hp, tag):
    side, y = states.RIBBONS[tag]
    P = BuggyPart(f"ribbon_{tag}", hp)
    near, far = sorted((side * 0.10, side * 0.24))
    P.box(box_pts(near, far, y - 0.0225, y + 0.0225, 0.155, 0.25), pal.CANVAS, drop=())
    return P


def rest_parts(hp, wear):
    parts = [body(hp), hoop(hp), post(hp), gun(hp), rack(hp), cap_shade(hp, wear), visor(hp, wear), bonnet(hp, wear)]
    parts += [door(hp, -1, wear), door(hp, 1, wear), seat(hp, wear), floor(hp, wear)]
    parts += [wheel(hp, tag, wear) for tag in states.WHEEL_AXLES]
    parts += [ribbon(hp, tag) for tag in states.RIBBONS]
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
