"""Working-beat checks on one yard GLB: the door leaves and the cranes have room for their full travel, and the opened yard lets
the shipped infantry walk out (plain Python with numpy, no Blender).

Each door leaf slides along X into the wall wing beside the gate until its inner edge clears the opening. From the pose a state
gives it (the damage table's shift), the box of the leaf swept to its open pose must cross no triangle of any other part
(`barracks_tri.boxes_hit`, an exact separating-axis test), except the designed overlaps: the reveal at the gate edge the leaf
spills into and the floor plane it sinks through. Each crane turns about its mast axis: every 2 degrees from one end of its swing
to the other, every other part's triangles are turned into the crane's frame and tested against the box of each welded piece of
the crane (mast and jib), the same exact test. `fit_problems` walks the infantry of public/models/meridian/units/infantry.glb
(its box, measured from the GLB) from the hall through the open gate and down the ramp until its box reaches the footing curb,
a step of 0.01 along the centre line and beside it; any triangle in that box is a defect.
"""

import os

import numpy as np

import barracks_tri as tri
import slab_works_check as gltf
import yard_states as layout
import yard_support as pieces

CLEAR = 0.002
FLAT = 1e-6
HERE = os.path.dirname(os.path.abspath(__file__))
INFANTRY = os.path.join(HERE, "..", "..", "..", "public", "models", "meridian", "units", "infantry.glb")
LANE_STEP = 0.01
LANE_FROM, LANE_TO = 0.0, -1.13
LANE_OFFSETS = (0.0, -0.08, 0.08)
FEET = 0.004
LANDING = layout.PLINTH_HALL[2] - layout.PLINTH_OUTSETS[1]
RAMP = (LANDING - layout.PLINTH_RUN, LANDING)
DECK = 0.10
SWING_STEP = 2


def box(low, high):
    return np.array(low, dtype=float), np.array(high, dtype=float)


def allowed_volumes():
    """The reveal slots in the wall ends at the gate edge, the wall ends the leaves spill into."""
    y0, y1 = layout.KEEP[2], layout.KEEP[2] + layout.WALL_THICKNESS
    return [box((edge - 0.01, y0, layout.FLOOR - 0.01), (edge + 0.01, y1, layout.GATE_TOP + 0.01)) for edge in layout.GATE]


def on_floor_plane(triangles):
    """Flat triangles at the floor height: the leaves sink through the floor by design (one big face runs under the wall)."""
    return np.all(np.abs(triangles[:, :, 2] - layout.FLOOR) < FLAT, axis=1)


def designed(triangles):
    centres = triangles.mean(axis=1)
    hit = on_floor_plane(triangles)
    for low, high in allowed_volumes():
        hit |= np.all((centres >= low) & (centres <= high), axis=1)
    return hit


def travel_left(wear, name):
    return layout.DOOR_OPEN[name][0] - layout.own_shift(wear, name)[0]


def leaf_problems(model):
    problems = []
    by_part = model.triangles_by_part()
    for name in layout.DOOR_LEAVES:
        if name not in model.parts:
            continue
        points = by_part[name].reshape(-1, 3)
        travel = travel_left(model.wear, name)
        low, high = points.min(axis=0), points.max(axis=0)
        low[0], high[0] = low[0] + min(travel, 0.0), high[0] + max(travel, 0.0)
        for part, triangles in ((p, t) for p, t in by_part.items() if p != name):
            hit = triangles[tri.boxes_hit(triangles, low + CLEAR, high - CLEAR) & ~designed(triangles)]
            if len(hit):
                problems.append(f"door {name} travel of {travel:.2f} tile hits {part} ({len(hit)} triangles)")
    return problems


def turned(triangles, pivot, degrees):
    """The triangles turned about the vertical line through `pivot`."""
    angle = np.radians(degrees)
    rotation = np.array([[np.cos(angle), -np.sin(angle), 0.0], [np.sin(angle), np.cos(angle), 0.0], [0.0, 0.0, 1.0]])
    return (triangles - pivot) @ rotation.T + pivot


def crane_problems(model):
    """Every crane over its whole swing meets no triangle of another part, and stays on the roof half it stands on."""
    problems, by_part = [], model.triangles_by_part()
    for name in layout.CRANES:
        if name not in model.parts:
            continue
        pivot, others = model.pivot(name), {part: t for part, t in by_part.items() if part != name}
        boxes = [(p.reshape(-1, 3).min(axis=0), p.reshape(-1, 3).max(axis=0)) for p in pieces.welded_pieces(by_part[name])]
        for degrees in range(-int(layout.CRANE_SWING), int(layout.CRANE_SWING) + 1, SWING_STEP):
            for part, triangles in others.items():
                local = turned(triangles, pivot, -degrees)
                hits = sum(int(tri.boxes_hit(local, low + CLEAR, high - CLEAR).sum()) for low, high in boxes)
                if hits:
                    problems.append(f"crane {name} at {degrees} degrees hits {part} ({hits} triangles)")
    return problems


def travel_problems(model):
    return leaf_problems(model) + crane_problems(model)


def posed_parts(model):
    """Each part's world triangles with every door leaf run out to its open pose (a node move along X)."""
    by_part = model.triangles_by_part()
    for name in layout.DOOR_LEAVES:
        if name in by_part:
            by_part[name] = by_part[name] + np.array([travel_left(model.wear, name), 0.0, 0.0])
    return by_part


def infantry_extent():
    """(low, high) of the shipped infantry around its base centre (x, y, z up)."""
    points = gltf.Model(INFANTRY, 100, "").all_verts()
    return points.min(axis=0), points.max(axis=0)


def ground(y):
    """Height of the walking surface at y: the deck, the ramp up to the landing, the floor."""
    start, end = RAMP
    return float(np.interp(y, [start, end], [DECK + 0.012, layout.FLOOR], left=DECK, right=layout.FLOOR))


def lane_box(extent, x, y):
    low, high = extent
    feet = max(ground(y + low[1]), ground(y + high[1])) + FEET
    return np.array([x + low[0], y + low[1], feet]), np.array([x + high[0], y + high[1], feet + (high[2] - low[2])])


def fit_problems(model):
    """Walk the shipped infantry through the open gate: no triangle may enter its box."""
    if not all(leaf in model.parts for leaf in layout.DOOR_LEAVES):
        return []
    triangles = np.concatenate(list(posed_parts(model).values()))
    extent = infantry_extent()
    problems = []
    for x in LANE_OFFSETS:
        for y in np.arange(LANE_FROM, LANE_TO, -LANE_STEP):
            low, high = lane_box(extent, x, y)
            hits = tri.boxes_hit(triangles, low, high)
            if hits.any():
                problems.append(f"infantry at x {x:+.2f}, y {y:.2f} meets {int(hits.sum())} triangles, first at {np.round(triangles[hits][0].mean(axis=0), 3).tolist()}")
                break
    return problems
