"""Power plant equipment parts: the turbine housing, the double stack, vents, guy anchors, the coolant duct, the battery cabinets
and the transformer. Every part is built from boxes and ring-sharing frustums (structure_round), with the faces that would touch
another part deleted, so the low and the high poly have the same large forms and no hidden contact face.
"""

import math

import power_states as layout
import structure_kit as kit
import structure_round as rounds
from harvester_geo import IRON, SLAB, STEEL, TEAM, V, box_pts
from power_states import (
    BED_HEIGHT, CABINET_DEPTH, CABINET_GAP, CABINET_HEIGHT, CABINET_HOOD, CABINET_SITES, FLOOR, GUY_SITES, KEEP, LID_TOP, PIPE_FLANGE_PROUD,
    PIPE_FLANGE_WIDTH, PIPE_FLANGES, PIPE_HEIGHT, PIPE_RISER_HEIGHT, PIPE_RISER_WIDTH, PIPE_RISERS, PIPE_SPAN, PIPE_WIDTH, PIPE_X,
    STACK_SITES, TRANSFORMER_BODY, TRANSFORMER_BUSHING_HEIGHT, TRANSFORMER_BUSHING_RADIUS, TRANSFORMER_BUSHINGS, TRANSFORMER_FIN_DEPTH,
    TRANSFORMER_FIN_HEIGHT, TRANSFORMER_FIN_WIDTH, TRANSFORMER_FINS, TRANSFORMER_HEIGHT, TRANSFORMER_Y, TURBINE_AXIS_X, TURBINE_ENDS,
    TURBINE_RADIUS, TURBINE_SPAN, VALVE_SEGMENTS, VALVE_TIERS, VENT_CAP, VENT_GRILLE_PROUD, VENT_HEIGHT, VENT_SITES, VENT_SIZE,
)
from structure_kit import StructPart

APOTHEM = math.cos(math.pi / rounds.SEGMENTS)
FACET_HALF = TURBINE_RADIUS * math.sin(math.pi / rounds.SEGMENTS)
BED_TOP = LID_TOP + BED_HEIGHT
TURBINE_AXIS_Z = BED_TOP + TURBINE_RADIUS * APOTHEM


def turbine_end(part, sign, y_from):
    """The tapering end of the housing: a cone, a neck and a shaft stub, each joined ring to ring; sign -1 is the south end."""
    x, radius = TURBINE_AXIS_X, TURBINE_RADIUS
    for index, (length, end_radius) in enumerate(TURBINE_ENDS):
        outer = y_from + sign * length
        far = index == len(TURBINE_ENDS) - 1
        start, end = ((x, outer, TURBINE_AXIS_Z), (x, y_from, TURBINE_AXIS_Z)) if sign < 0 else ((x, y_from, TURBINE_AXIS_Z), (x, outer, TURBINE_AXIS_Z))
        radii = (end_radius, radius) if sign < 0 else (radius, end_radius)
        inner_cap, outer_cap = ("E", "S") if sign < 0 else ("S", "E")
        rounds.lying_frustum(part, start, end, radii, IRON, drop=inner_cap + ("" if far else outer_cap))
        y_from, radius = outer, end_radius


def turbine(hp, wear):
    """The housing: a cylinder with a flat seat on a bed and a tapering end at each side; it hums by vertex pulse in the game."""
    y0, y1 = TURBINE_SPAN
    x = TURBINE_AXIS_X
    part = StructPart("turbine", hp, pivot=(x, (y0 + y1) / 2, LID_TOP))
    rounds.bed(part, x, TURBINE_SPAN, FACET_HALF, LID_TOP, BED_TOP, FACET_HALF, IRON)
    rounds.flat_cylinder(part, (x, y0, TURBINE_AXIS_Z), (x, y1, TURBINE_AXIS_Z), (TURBINE_RADIUS,) * 2, SLAB, drop="SE")
    turbine_end(part, -1, y0)
    turbine_end(part, 1, y1)
    part.markers["anchor_hum"] = V(x, (y0 + y1) / 2, TURBINE_AXIS_Z + TURBINE_RADIUS)
    return part


def stack(hp, wear, name):
    """The stack from its tier profile: ring-sharing frustums, the collar flare and the cap in the TEAM mask; a broken one ends flat."""
    centre, top = STACK_SITES[name], layout.stack_top(wear, name)
    part = StructPart(name, hp, pivot=(*centre, LID_TOP))
    tiers = layout.stack_tiers(top)
    for index, (z0, z1, r0, r1, team) in enumerate(tiers):
        rounds.tier(part, centre, z0, z1, (r0, r1), TEAM if team else SLAB, team=team, drop="S" if index == len(tiers) - 1 else "SE")
    part.markers[f"anchor_exhaust_{name[-1]}"] = V(*centre, top)
    return part


def vent(part, x, y):
    width, depth = VENT_SIZE
    low, high = LID_TOP, LID_TOP + VENT_HEIGHT
    part.box(box_pts(x - width / 2, x + width / 2, y - depth / 2, y + depth / 2, low, high), SLAB, drop=("B", "T"), ch=0.0, relief=0.3)
    part.box(box_pts(x - width / 2 - VENT_CAP, x + width / 2 + VENT_CAP, y - depth / 2 - VENT_CAP, y + depth / 2 + VENT_CAP, high, high + 0.02), IRON, drop=(), ch=0.0)
    grille = low + 0.02
    part.box(box_pts(x - width / 2 + 0.01, x + width / 2 - 0.01, y - depth / 2 - VENT_GRILLE_PROUD, y - depth / 2, grille, grille + 0.03), IRON, drop=("F",), ch=0.0)


def vents(hp, wear):
    part = StructPart("vents", hp, pivot=(*VENT_SITES[0], LID_TOP))
    for x, y in VENT_SITES:
        vent(part, x, y)
    return part


def guy_anchors(hp, wear):
    return kit.guy_anchors(hp, GUY_SITES, LID_TOP)


def valve(part, y, base_z):
    """A hand valve on a riser: a neck, a flare and a wheel rim, eight-sided, joined ring to ring."""
    z = base_z
    for index, (height, r0, r1) in enumerate(VALVE_TIERS):
        rounds.tier(part, (PIPE_X, y), z, z + height, (r0, r1), STEEL, drop="S" if index == len(VALVE_TIERS) - 1 else "SE", segs=VALVE_SEGMENTS)
        z += height


def pipes(hp, wear):
    """The coolant duct on the east margin: a box run with three flange bands and two risers, each with a hand valve."""
    y0, y1 = PIPE_SPAN
    half, top = PIPE_WIDTH / 2, FLOOR + PIPE_HEIGHT
    part = StructPart("pipes", hp, pivot=(PIPE_X, (y0 + y1) / 2, FLOOR))
    part.box(box_pts(PIPE_X - half, PIPE_X + half, y0, y1, FLOOR, top), IRON, drop=("B",), ch=0.0, relief=0.3)
    reach, proud = PIPE_FLANGE_WIDTH / 2, PIPE_FLANGE_PROUD
    for y in PIPE_FLANGES:
        part.box(box_pts(PIPE_X - half - proud, PIPE_X + half + proud, y - reach, y + reach, FLOOR, top + proud), STEEL, drop=("B",), ch=0.0, bolts=0.05)
    riser = PIPE_RISER_WIDTH / 2
    for y in PIPE_RISERS:
        part.box(box_pts(PIPE_X - riser, PIPE_X + riser, y - riser, y + riser, top, FLOOR + PIPE_RISER_HEIGHT), IRON, drop=("B",), ch=0.0)
        valve(part, y, FLOOR + PIPE_RISER_HEIGHT)
    return part


def cabinets(hp, wear, name):
    """Two battery cabinets against the north wall face, each with a vent hood on top and a louvre recess on the front (high poly)."""
    x0, x1 = CABINET_SITES[name]
    width = (x1 - x0 - CABINET_GAP) / 2
    part = StructPart(name, hp, pivot=((x0 + x1) / 2, KEEP[3], FLOOR))
    hood_x, hood_y, hood_z = CABINET_HOOD
    top = FLOOR + CABINET_HEIGHT
    for left in (x0, x1 - width):
        faces = part.box(box_pts(left, left + width, KEEP[3], KEEP[3] + CABINET_DEPTH, FLOOR, top), SLAB, drop=("B", "K"), roles={"T": IRON}, ch=0.0)
        middle = left + width / 2
        part.box(box_pts(middle - hood_x / 2, middle + hood_x / 2, KEEP[3] + CABINET_DEPTH - hood_y - 0.03, KEEP[3] + CABINET_DEPTH - 0.03, top, top + hood_z), IRON, drop=("B",), ch=0.0)
        if part.hp and faces["F"].is_valid:
            part.slots(faces["F"], 4, 0.006, IRON)
    return part


def transformer(hp, wear):
    """A transformer on the west margin: a tank, five cooling fins on its west face and two bushings on top."""
    x0, x1 = TRANSFORMER_BODY
    y0, y1 = TRANSFORMER_Y
    top = FLOOR + TRANSFORMER_HEIGHT
    part = StructPart("transformer", hp, pivot=((x0 + x1) / 2, (y0 + y1) / 2, FLOOR))
    part.box(box_pts(x0, x1, y0, y1, FLOOR, top), SLAB, drop=("B",), roles={"T": IRON}, ch=0.0, relief=0.3)
    reach = TRANSFORMER_FIN_WIDTH / 2
    for y in TRANSFORMER_FINS:
        part.box(box_pts(x0 - TRANSFORMER_FIN_DEPTH, x0, y - reach, y + reach, FLOOR, FLOOR + TRANSFORMER_FIN_HEIGHT), STEEL, drop=("B", "R"), ch=0.0)
    for y in TRANSFORMER_BUSHINGS:
        rounds.tier(part, ((x0 + x1) / 2, y), top, top + TRANSFORMER_BUSHING_HEIGHT, (TRANSFORMER_BUSHING_RADIUS,) * 2, STEEL, drop="S", segs=VALVE_SEGMENTS)
    return part
