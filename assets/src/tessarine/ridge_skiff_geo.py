"""Tessarine ridge skiff geometry, shared by the low-poly game mesh and the high-poly bake source.

`build(hp, wear)` returns Part objects (bmesh, world space, +Y forward, z up, tiles) and effect anchors. Every part is built
at rest: the parts that animate or bend (sail, jib, launcher mount, runners) take their damage as a node transform
from ridge_skiff_states, so only the parts whose shape really changes (jib holes, slack stay, scorched stubs, the burnt launcher
cover) are rebuilt per state. The mast, sail, stay and jib are one composition in ridge_skiff_rig.

Frame and skin: the runners are dark at both shoes and sleeved in canvas between them, like the mast.
Height budget (tiles, the class box is 0.50 high): 0.00-0.15 air under the middle of each arched runner (T4), the runner
tube 0.15 thick above it (centre 0.225 at the middle, 0.075 at the contacts), hull belly 0.16 and deck 0.28, floats 0.17-0.315,
launcher top 0.42, mast head and sail head 0.50. The hull sits in the runners (its sides overlap their inner faces by 0.025) and the floats sit on
the runners (0.045 overlap), so the frame carries every part and no part hangs on cloth.
Every finished part is rebuilt in canonical element order.
"""

import math
import os
import sys

from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(globals().get("__file__", "assets/src/tessarine/ridge_skiff_geo.py")))
for path in (HERE, os.path.join(HERE, "..", "meridian")):
    if path not in sys.path:
        sys.path.insert(0, path)
import ridge_skiff_rig as rig
import ridge_skiff_states as states
from harvester_geo import lerp
from ridge_skiff_part import CANVAS, SCORCH, SPAR, STEEL, TEAM, Loft, SkiffPart, V, loft, ring_points, straight_tube

RUNNER_X = 0.195
RUNNER_APOTHEM = 0.075
RUNNER_Y0, RUNNER_Y1 = -0.44, 0.40
AIR_UNDER_MIDDLE = 0.15
HULL_BELLY, HULL_DECK = 0.16, 0.28
MUZZLE_Y, BARREL_Z, BARREL_R = 0.555, 0.35, 0.035
MOUNT_Y, BARREL_ROOT = 0.34, 0.02
MOUNT_RINGS = ((0.22, 0.08), (0.36, 0.08), (0.395, 0.062), (0.42, 0.03))


def runner_centre(y):
    """Centre line of the arched runner: 0.15 of air under the middle, the contacts at the two ends."""
    mid, half = (RUNNER_Y0 + RUNNER_Y1) / 2, (RUNNER_Y1 - RUNNER_Y0) / 2
    t = (y - mid) / half
    return RUNNER_APOTHEM + AIR_UNDER_MIDDLE * (1.0 - t * t), -2 * AIR_UNDER_MIDDLE * t / half


NOSE_LENGTH, NOSE_SCALE = 0.05, 0.4


def nose_ring(ring, y_shift):
    """The end ring shrunk about its underside line, moved on along the runner: a blunt rounded tip that rests on z 0."""
    cx = sum(p.x for p in ring) / len(ring)
    return [V(cx + (p.x - cx) * NOSE_SCALE, p.y + y_shift, p.z * NOSE_SCALE) for p in ring]


def runner_rings(side, hp):
    """Octagonal (low) or round (high) upright rings with a flat underside, stretched in z so the tube stays 0.15 thick square to
    the arch. The end rings rest on z 0 and close to a nose ring on the same line, so the runner end is one contact line and
    tilting about it never dips below the ground."""
    count = 25 if hp else 9
    segs = 16 if hp else 8
    rings = []
    for i in range(count):
        y = lerp(RUNNER_Y0, RUNNER_Y1, i / (count - 1))
        z, slope = runner_centre(y)
        stretch = math.sqrt(1.0 + slope * slope)
        radius = RUNNER_APOTHEM / (1.0 if hp else math.cos(math.pi / segs))
        rings.append(ring_points(V(side * RUNNER_X, y, z), (V(1, 0, 0), V(0, 0, stretch)), radius, segs, math.pi / segs - math.pi / 2))
    for ring in (rings[0], rings[-1]):
        lift = -min(p.z for p in ring)
        for p in ring:
            p.z += lift
    return [nose_ring(rings[0], -NOSE_LENGTH)] + rings + [nose_ring(rings[-1], NOSE_LENGTH)]


SLEEVE_SPAN = (0.2, 0.8)


def runner_regions(segments, variant):
    """Bare dark shoes at both ends, a canvas sleeve over the middle of the arch; the wreck has burnt the sleeve back to the spar."""
    return [SPAR if variant == "bare" or not SLEEVE_SPAN[0] <= i / segments < SLEEVE_SPAN[1] else CANVAS for i in range(segments)]


def runner(hp, side, variant):
    tag = "L" if side < 0 else "R"
    P = SkiffPart(f"runner_{tag}", hp, (side * RUNNER_X, RUNNER_Y0 - NOSE_LENGTH, 0.0))
    rings = runner_rings(side, hp)
    regions = runner_regions(len(rings) - 1, variant)
    P.tube(rings, lambda i: regions[i])
    P.triangulate()
    P.markers[f"anchor_dust_{tag}"] = V(side * RUNNER_X, RUNNER_Y0 + 0.03, 0.06)
    return P


HULL_STATIONS = (
    (-0.53, 0.035, 0.08), (-0.45, 0.09, 0.10), (-0.30, 0.13, 0.12), (-0.05, 0.157, 0.12), (0.15, 0.152, 0.12), (0.30, 0.11, 0.12),
    (0.39, 0.06, 0.06), (0.44, 0.02, 0.04),
)
HULL_RING = 8


def hull_ring(y, half_width, height):
    """Eight-sided rounded section on a flat keel, its belly at HULL_BELLY."""
    centre = V(0.0, y, HULL_BELLY + height / 2)
    return ring_points(centre, (V(half_width, 0, 0), V(0, 0, height / 2)), 1.0, HULL_RING, -math.pi / 2 + math.pi / HULL_RING)


def hull(hp):
    """A canvas canoe hull as one closed solid: rounded sections, its sides seated in the runners."""
    P = SkiffPart("hull", hp, (0.0, 0.0, HULL_BELLY))
    P.markers["smoke_hull"] = V(0.0, -0.45, HULL_DECK + 0.02)
    loft(P, [hull_ring(*station) for station in HULL_STATIONS], lambda i, j: CANVAS, Loft(caps=(CANVAS, CANVAS)))
    P.triangulate()
    return P


FLOAT_SECTION = ((0.225, 0.17), (0.32, 0.17), (0.35, 0.21), (0.335, 0.29), (0.285, 0.315), (0.225, 0.30))
FLOAT_CENTRE = (0.29, 0.24)
FLOAT_Y = (-0.34, 0.30)
FLOAT_STATIONS = (0.0, 0.12, 0.28, 0.5, 0.72, 0.88, 1.0)
FLOAT_SCALE = (0.5, 0.82, 0.96, 1.0, 0.96, 0.82, 0.45)
STUB_Y, STUB_SQUASH = (-0.10, 0.12), 0.7
FLOAT_REGIONS = (CANVAS, CANVAS, TEAM, TEAM, CANVAS, CANVAS)
FLOAT_SPEC = Loft(team_span=(2, 4))
STUB_SPEC = Loft(caps=(SCORCH, SCORCH), team_span=(2, 4))


def float_pod(hp, side, variant):
    """A low sponson float; its TEAM band is the outer face and shoulder, and it is scorched down to a stub at the wreck."""
    tag = "L" if side < 0 else "R"
    stub = variant == "stub"
    P = SkiffPart(f"float_{tag}", hp, (side * FLOAT_CENTRE[0], 0.0, FLOAT_CENTRE[1]))
    y0, y1 = STUB_Y if stub else FLOAT_Y
    squash = STUB_SQUASH if stub else 1.0
    stations = []
    for frac, scale in zip(FLOAT_STATIONS, FLOAT_SCALE):
        s = scale * squash
        stations.append([V(side * (FLOAT_CENTRE[0] + (x - FLOAT_CENTRE[0]) * s), lerp(y0, y1, frac), FLOAT_CENTRE[1] + (z - FLOAT_CENTRE[1]) * s)
                         for x, z in FLOAT_SECTION])
    regions = tuple(SCORCH if stub and r == CANVAS else r for r in FLOAT_REGIONS)
    loft(P, stations, regions, STUB_SPEC if stub else FLOAT_SPEC)
    return P


def mount(hp, variant):
    """A rounded launcher pedestal on the deck under a canvas cover, which burns back to the bare pedestal frame at the wreck."""
    P = SkiffPart("mount", hp, (0.0, MOUNT_Y, HULL_DECK))
    segs = 12 if hp else 8
    rings = [ring_points(V(0.0, MOUNT_Y, z), (V(1, 0, 0), V(0, 1, 0)), r / math.cos(math.pi / segs), segs, math.pi / segs) for z, r in MOUNT_RINGS]
    region = SPAR if variant == "frame" else CANVAS
    caps = P.tube(rings, lambda i: region)
    P.drop_face_of(caps["start"])
    return P


def barrel(hp):
    muzzle_start = MOUNT_Y + BARREL_ROOT
    P = SkiffPart("barrel", hp, (0.0, muzzle_start, BARREL_Z))
    P.markers["anchor_muzzle"] = V(0.0, MUZZLE_Y, BARREL_Z)
    segs = 16 if hp else 8
    start = straight_tube(P, (0.0, muzzle_start, BARREL_Z), (0.0, MUZZLE_Y - 0.04, BARREL_Z), BARREL_R, segs, STEEL)
    P.drop_face_of(start["start"])
    straight_tube(P, (0.0, MUZZLE_Y - 0.04, BARREL_Z), (0.0, MUZZLE_Y, BARREL_Z), BARREL_R + 0.008, segs, SPAR)
    return P


def parts_for(hp, wear):
    """Every part standing at this wear state, in a fixed order."""
    made = [hull(hp), runner(hp, -1, states.variant(wear, "runner_L")), runner(hp, 1, states.variant(wear, "runner_R"))]
    made += [float_pod(hp, -1, states.variant(wear, "float_L")), float_pod(hp, 1, states.variant(wear, "float_R"))]
    made.append(rig.sail(hp, states.variant(wear, "sail")))
    optional = (
        ("mast", rig.mast), ("jib", lambda h: rig.jib(h, states.variant(wear, "jib"))),
        ("stay", lambda h: rig.stay(h, states.variant(wear, "stay"))),
    )
    made += [build_part(hp) for name, build_part in optional if not states.is_gone(wear, name)]
    return made + [mount(hp, states.variant(wear, "mount")), barrel(hp)]


def node_matrix(part, wear):
    """World matrix of the part's node transform: rotations about its pivot in X, Y, Z order, then the shift."""
    rx, ry, rz, shift = states.node_entry(part.name, wear)
    pivot = Vector(part.pivot)
    matrix = Matrix.Identity(4)
    for axis, degrees in (("Z", rz), ("Y", ry), ("X", rx)):
        matrix = matrix @ Matrix.Rotation(math.radians(degrees), 4, axis)
    return Matrix.Translation(Vector(shift)) @ Matrix.Translation(pivot) @ matrix @ Matrix.Translation(-pivot)


def node_transforms(parts, wear):
    return {part.name: node_matrix(part, wear) for part in parts if part.name in states.NODE}


def world_transforms(parts, wear):
    """The matrix that poses each part in the scene: its own node transform after its parents' (the barrel rides the mount)."""
    own = node_transforms(parts, wear)
    names = {part.name for part in parts}

    def posed(name):
        parent = states.PARENT.get(name)
        matrix = own.get(name, Matrix.Identity(4))
        return posed(parent) @ matrix if parent in names else matrix

    return {name: posed(name) for name in names}


def build(hp, wear):
    parts = parts_for(hp, wear)
    for index, part in enumerate(parts):
        part.finish(index)
    anchors = {}
    for part in parts:
        anchors.update(part.markers)
    return parts, anchors
