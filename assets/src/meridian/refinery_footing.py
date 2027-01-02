"""The refinery's footing course: structure_kit's footing with the dock lane cut down to grade.

The kit's course runs the full perimeter with a deck pan between it and the plinth. Here the east run and the deck are cut away
over the lane (|y| <= LANE_HALF, from the plinth step to the perimeter), so every wheel of the docked harvester stands on the
ground of the ring tile, as the harvester does when it backs in. The cut is a deviation from chapter 01 4.3 (an unbroken curb).
The pan is a sheet over a void: the cut edges are closed with skirts down to the ground. Damping pads and bolts stay off the lane.
"""

import structure_kit as kit
from harvester_geo import SLAB, V, box_pts
from structure_kit import FOOTING, StructPart

BOLT_CLEARANCE = 0.02


def ring_boxes(footprint, inner, lane_half):
    """The kit's ring boxes, the east run split in two where the lane crosses it (the new end faces stay)."""
    boxes = []
    for a, b, c, d, drop in kit.ring_pieces(footprint, inner):
        if a == inner[1]:
            boxes += [(a, b, c, -lane_half, ("B", "K")), (a, b, lane_half, d, ("B", "F"))]
        else:
            boxes.append((a, b, c, d, drop))
    return boxes


def wall(part, start, end):
    """A vertical quad from the ground to the deck along start-end (x, y); its normal is the direction of travel crossed with up."""
    (ax, ay), (bx, by) = start, end
    part.face([V(ax, ay, 0.0), V(bx, by, 0.0), V(bx, by, kit.DECK_HEIGHT), V(ax, ay, kit.DECK_HEIGHT)], SLAB)


def sheet(part, rect):
    x0, x1, y0, y1 = rect
    z = kit.DECK_HEIGHT
    if x1 - x0 > 1e-6 and y1 - y0 > 1e-6:
        part.face([V(x0, y0, z), V(x1, y0, z), V(x1, y1, z), V(x0, y1, z)], SLAB)


def deck(part, inner, hole, lane_half):
    """The deck pan around the plinth, the east part cut at the lane, and skirts on the cut edges (toward the lane)."""
    x0, x1, y0, y1 = inner
    hx0, hx1, hy0, hy1 = hole
    for rect in ((x0, x1, y0, hy0), (x0, x1, hy1, y1), (x0, hx0, hy0, hy1), (hx1, x1, hy0, -lane_half), (hx1, x1, lane_half, hy1)):
        sheet(part, rect)
    wall(part, (x1, -lane_half), (hx1, -lane_half))
    wall(part, (hx1, lane_half), (x1, lane_half))
    wall(part, (hx1, -lane_half), (hx1, lane_half))


def pads(footprint, lane_half):
    """The kit's pad sites; the east midspan pad, which would stand in the lane, becomes one pad on each stub of the east run."""
    x0, x1, y0, y1 = footprint
    width = kit.RING_WIDTH
    sites = [site for site in kit.pad_sites(footprint, width) if not (site[0] == x1 - width / 2 and site[1] == (y0 + y1) / 2)]
    middle = (lane_half + y1 - width) / 2
    return sites + [(x1 - width / 2, side * middle, kit.PAD_ACROSS, kit.PAD_ALONG) for side in (-1, 1)]


def bolts(footprint, lane_half):
    return [(x, y) for x, y in kit.bolt_sites(footprint, kit.RING_WIDTH) if not (x == footprint[1] - kit.RING_WIDTH / 2 and abs(y) < lane_half + BOLT_CLEARANCE)]


def lane_footing(hp, footprint, plinth_outer, lane_half):
    part = StructPart("footing", hp)
    top = kit.RING_HEIGHT + kit.DECK_HEIGHT
    inner = kit.inset_rect(footprint, kit.RING_WIDTH)
    for a, b, c, d, drop in ring_boxes(footprint, inner, lane_half):
        part.box(box_pts(a, b, c, d, 0.0, top), FOOTING, drop=drop)
    deck(part, inner, plinth_outer, lane_half)
    for x, y, size_x, size_y in pads(footprint, lane_half):
        kit.pad(part, x, y, size_x, size_y, top)
    for x, y in bolts(footprint, lane_half):
        part.hex_bolt((x, y, top))
    return part
