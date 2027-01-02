"""Tessarine lifter geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns LiftPart objects (bmesh in world space, +Y forward, tiles) and effect anchors for wear 100 / 60 / 25 / 0
(0 = wreck). Every part is built at rest and damage is a node offset (tess_lifter_states), so pivots and anchors stay on their
joints. The pad soles of the four legs are z 0 in every state (chapter 00 1.2: altitude is code).

Layout, +Y forward: an open tube spine with a front cross-beam and a rear cross-bar carries four thin-ring rotor guards in a
staggered trapezoid (wide front pair, narrow rear pair on the tail boom). Each guard wears a lip sleeve, a tent of two faces over the
tube's outer shoulder (TEAM on the top face, canvas on the outboard one) that follows the ring's own steps. Each rotor is a hub with
three canvas vanes on the beam or bar. A cradle of four 0.15 arms slings a canvas net under the open centre, a rounded cab under a
canvas shade covers the seat, and a TEAM canvas arch roofs the tail boom. The legs splay from the beams to upturned-toe skids.
"""

import math

from mathutils import Matrix, Vector

import tess_lifter_states as states
import tess_palette as pal
from harvester_geo import V, tri_count
from tess_harvester_geo import trough
from tess_kit import Cloth
from tess_lifter_solids import LiftPart, polygon_loop, turned_about_z, vane_rings

__all__ = ["ANCHOR_HOSTS", "build", "node_transforms", "parents", "tri_count"]
ANCHOR_HOSTS, parents = states.ANCHOR_HOSTS, states.parents
TUBE_R, SPAR_Z, RING_Z = states.TUBE_R, states.SPAR_Z, states.RING_Z
HALF_LENGTH = 0.70
BEAM_Y, BAR_Y = 0.30, -0.38
BEAM_HALF, BAR_HALF = 0.54, 0.45
ARM_X, ARM_YS, ARM_Z = 0.14, (0.13, -0.15), 0.245
NET_DEPTH = 0.04
HUB_R, BLADE_Z, BLADE_THICK, BLADE_ROOT, BLADE_TIP, BLADE_PITCH = 0.05, 0.42, 0.045, 0.13, 0.09, 14.0
HUB_TOP = 0.46
STUB_LENGTH = 0.05
SKID_HALF, TOE_Z = 0.14, 0.135
LEG_TOPS = {"FL": (-0.40, BEAM_Y), "FR": (0.40, BEAM_Y), "BL": (-0.15, BAR_Y), "BR": (0.15, BAR_Y)}
LEG_PADS = {"FL": (-0.50, 0.36), "FR": (0.50, 0.36), "BL": (-0.22, -0.48), "BR": (0.22, -0.48)}
SLEEVE_BULGE = 1.3
SLEEVE_SIDES = 5
LIP_TURNS = 0.3
LIP_STUB_TURNS = 0.1


def ring_steps(hp):
    return 20 if hp else 10


def tube_segs(hp):
    return 10 if hp else 5


def skid_segs(hp):
    return 16 if hp else 8


def spine(hp):
    P = LiftPart("frame", hp)
    P.tube(V(0, -HALF_LENGTH, SPAR_Z), V(0, HALF_LENGTH, SPAR_Z), TUBE_R, pal.SPAR, tube_segs(hp))
    for y in (-0.55, 0.15, 0.55):
        P.lashing(V(0, y, SPAR_Z), (0, 1, 0), TUBE_R)
    return P


def cross_member(hp, name, y, half):
    P = LiftPart(name, hp)
    P.tube(V(-half, y, SPAR_Z), V(half, y, SPAR_Z), TUBE_R, pal.SPAR, tube_segs(hp))
    for x in (-0.6 * half, 0.6 * half):
        P.lashing(V(x, y, SPAR_Z), (1, 0, 0), TUBE_R)
    return P


def guard(hp, corner, wear):
    """The ring guard without the arc its lip sleeve replaces, so no tube face sits hidden under the sleeve."""
    side, x, y, radius, _ = states.RINGS[corner]
    start, span, segments = lip_sweep(corner, hp, wear)
    P = LiftPart(f"guard_{corner}", hp, V(side * x, y, RING_Z))
    rest = (start + span, 1.0 - span, ring_steps(hp) - segments)
    P.revolve_z(polygon_loop((radius, RING_Z), TUBE_R, tube_segs(hp)), (side * x, y), ring_steps(hp), skin(wear), sweep=rest)
    if corner == "BL":
        P.markers["smoke_rotor"] = V(side * x, y, 0.50)
    return P


def sleeve_loop(radius):
    """(radius, z) points of the guard tube's pentagon section with the corners at 90, 18 and -54 degrees pushed out by SLEEVE_BULGE:
    a tent over the outer shoulder. Same at every detail level. The top face (0.11 across) is the TEAM band, the rest is canvas."""
    corners = polygon_loop((radius, RING_Z), TUBE_R, SLEEVE_SIDES)
    top, shoulder, heel, inner_low, inner_top = corners[0], corners[-1], corners[-2], corners[-3], corners[1]
    crest = [(radius + (r - radius) * SLEEVE_BULGE, RING_Z + (z - RING_Z) * SLEEVE_BULGE) for r, z in (top, shoulder, heel)]
    return [*crest, inner_low, inner_top]


def lip_sweep(corner, hp, wear):
    """(start turn, span in turns, segments) of the outboard arc the lip sleeve covers: front guards toward the bow, rear guards
    toward the stern; segments follow the ring's own steps so the sleeve sits flush on the ring."""
    side, _, y, _, _ = states.RINGS[corner]
    toward_bow = y > 0
    span = LIP_STUB_TURNS if states.stubbed(wear) else LIP_TURNS
    start = (0.0 if side > 0 else 0.5) - (0.0 if toward_bow == (side > 0) else span)
    return start, span, round(span * ring_steps(hp))


def lip(hp, corner, wear):
    side, x, y, radius, _ = states.RINGS[corner]
    P = LiftPart(f"lip_{corner}", hp, V(side * x, y, RING_Z))
    regions = [pal.TEAM, *[skin(wear)] * 4]
    P.revolve_z(sleeve_loop(radius), (side * x, y), ring_steps(hp), regions, sweep=lip_sweep(corner, hp, wear), cap_region=skin(wear))
    return P


def skin(wear):
    """Canvas, or the scorched remnant of it at the wreck (chapter 11 section 5: no untagged cloth survives)."""
    return pal.SCORCH if wear == 0 else pal.CANVAS


def blade_vane(P, corner, index, radius, wear, stub):
    matrix = turned_about_z(P.pivot, index * 360.0 / states.BLADES + 20.0 * states.CORNERS.index(corner))
    pitch = Matrix.Rotation(math.radians(BLADE_PITCH), 4, "X")
    reach = HUB_R + STUB_LENGTH if stub else radius
    region = pal.SPAR if stub else skin(wear)
    P.prism(vane_rings(0.035, reach, BLADE_ROOT / 2, BLADE_TIP / 2, BLADE_THICK), matrix @ pitch, region)


def rotor(hp, corner, wear):
    side, x, y, _, radius = states.RINGS[corner]
    hub = V(side * x, y, BLADE_Z)
    P = LiftPart(f"rotor_{corner}", hp, hub)
    P.tube(V(hub.x, hub.y, SPAR_Z + TUBE_R + 0.001), V(hub.x, hub.y, HUB_TOP), HUB_R, pal.SPAR, tube_segs(hp), caps=(False, True))
    stubs = states.blade_stubs(wear, corner)
    for index in range(states.BLADES):
        blade_vane(P, corner, index, radius, wear, index in stubs)
    return P


def leg(hp, corner):
    (tx, ty), (px, py) = LEG_TOPS[corner], LEG_PADS[corner]
    P = LiftPart(f"leg_{corner}", hp, V(tx, ty, SPAR_Z))
    P.tube(V(tx, ty, SPAR_Z), V(px, py, TUBE_R), TUBE_R, pal.SPAR, tube_segs(hp))
    runner = [V(px, py - SKID_HALF, TUBE_R), V(px, py + SKID_HALF - 0.05, TUBE_R), V(px, py + SKID_HALF + 0.03, TOE_Z)]
    P.polytube(runner, TUBE_R, pal.SPAR, skid_segs(hp))
    if corner in ("BL", "BR"):
        P.markers[f"anchor_dust_{corner[1]}"] = V(px, py - SKID_HALF - 0.04, 0.05)
    return P


def cradle(hp):
    P = LiftPart("cradle", hp, V(*states.CRADLE_PIVOT))
    for side in (-1, 1):
        for y in ARM_YS:
            P.tube(V(0, y, SPAR_Z), V(side * ARM_X, y, ARM_Z), TUBE_R, pal.SPAR, tube_segs(hp))
    P.markers["anchor_hook"] = V(0.0, 0.015, ARM_Z - NET_DEPTH - 0.02)
    return P


def net(hp, wear):
    P = LiftPart("net", hp, V(*states.CRADLE_PIVOT))
    surface, outward = trough((ARM_YS[1], ARM_YS[0]), lambda v: ARM_X, lambda v: NET_DEPTH, lambda v: ARM_Z, 0.0)
    P.cloth(Cloth(surface, states.CLOTHS["net"][1], pal.CANVAS, outward, inner_visible=True, keep=states.cell_kept(wear, "net"), span=(0.5, 0.31)))
    return P


def cab(hp, wear):
    P = LiftPart("cab", hp)
    P.tube(V(0, 0.48, 0.40), V(0, 0.62, 0.40), TUBE_R, skin(wear), tube_segs(hp))
    hoop = [V(-0.13, 0.44, 0.33), V(-0.13, 0.44, 0.40), V(0.13, 0.44, 0.40), V(0.13, 0.44, 0.33)]
    P.polytube(hoop, TUBE_R, pal.SPAR, tube_segs(hp))
    P.markers["smoke_engine"] = V(0.0, 0.55, 0.56)
    return P


def shade(hp, wear):
    P = LiftPart("shade", hp)

    def surface(u, v):
        return V(-0.17 + 0.34 * u, 0.42 + 0.28 * v, 0.49 - 0.05 * (2 * u - 1) ** 2 - 0.03 * (2 * v - 1) ** 2)

    P.cloth(Cloth(surface, states.CLOTHS["shade"][1], skin(wear), lambda u, v: V(0, 0, 1), keep=states.cell_kept(wear, "shade"), span=(0.34, 0.28)))
    return P


def stern(hp, wear):
    P = LiftPart("stern", hp)

    def surface(u, v):
        return V(-0.125 + 0.25 * u, -0.56 + 0.25 * v, 0.44 - 0.03 * (2 * u - 1) ** 2 - 0.015 * (2 * v - 1) ** 2)

    P.cloth(Cloth(surface, states.CLOTHS["stern"][1], skin(wear), lambda u, v: V(0, 0, 1), team=True, keep=states.cell_kept(wear, "stern"), span=(0.25, 0.25)))
    return P


def rest_parts(hp, wear):
    parts = [spine(hp), cross_member(hp, "beam", BEAM_Y, BEAM_HALF), cross_member(hp, "bar", BAR_Y, BAR_HALF)]
    parts += [guard(hp, c, wear) for c in states.CORNERS] + [lip(hp, c, wear) for c in states.CORNERS]
    parts += [rotor(hp, c, wear) for c in states.CORNERS] + [leg(hp, c) for c in states.CORNERS]
    parts += [cradle(hp), net(hp, wear), cab(hp, wear), shade(hp, wear), stern(hp, wear)]
    return [part for part in parts if not states.is_gone(wear, part.name)]


def effective_offsets(parts, wear):
    by_name = {part.name: part for part in parts}
    chain = parents(wear)

    def effective(name):
        own = Vector(states.shift_of(wear, name))
        parent = chain.get(name)
        return own + effective(parent) if parent in by_name else own

    return {name: effective(name) for name in by_name}


def build(hp, wear):
    parts = rest_parts(hp, wear)
    for name, offset in effective_offsets(parts, wear).items():
        part = next(p for p in parts if p.name == name)
        part.node_matrix = Matrix.Translation(offset) if offset.length else None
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
