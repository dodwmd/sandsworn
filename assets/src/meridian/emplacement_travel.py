"""Working-beat checks on one emplacement GLB: the turret sweeps 360 degrees clear of the base, the barrel tilts and recoils clear of
the gun port, and nothing floats at any yaw (plain Python with numpy, no Blender).

The turret (with its sight hood) and the barrel are measured from the GLB at the state's damage pose, turned back to the turret's own
frame and posed again: the turret about the collar axis, the barrel about the trunnion (total elevation from ELEVATION below and above
the state's own tilt) and along its own axis (recoil). Sweep (`swing_problems`): at every yaw in 5 degree steps for every combination
of lowest, rest and highest elevation with no recoil and full recoil, and in 1 degree steps for the lowest, rest and highest barrel,
the mover meets no triangle of the base (`structure_crossing.crossings`: exact edge-triangle crossings in both directions; the seat of the
turret on the collar is contact, not a crossing). The planar reach of the mover stays inside the footprint in every pose. Gun
(`gun_problems`): at every degree of elevation and every centimetre of recoil the barrel crosses no triangle of the turret, and every
point of it that is inside the front plane lies inside the gun port, ahead of the pocket bottom. Floating (`floating_problems`): at
several yaws every part is seated on its supports and every welded piece reaches the ground. `posed_soups` gives the whole model in the
extreme poses for the seal check.
"""

import numpy as np

import emplacement_states as layout
import structure_support as support
import structure_crossing as sweep
import structure_travel as travel

GROUP = ("turret", "barrel")
COARSE_STEP, FINE_STEP = 5, 1
ELEVATION_STEP, RECOIL_STEPS = 1.0, 9
SEAT_YAWS = (0, 45, 100, 160, 225, 300)
PORT_MARGIN = 0.005
REACH_TOLERANCE = 1e-4
TURRET_AXIS = np.array(layout.TURRET_PIVOT)
TRUNNION = np.array(layout.BARREL_PIVOT)
POSED_EXTREMES = ((90, layout.ELEVATION[1], layout.RECOIL), (200, layout.ELEVATION[0], 0.0))


def tilted(points, pivot, degrees):
    """The points turned about the X axis through `pivot` (a positive angle lifts +Y)."""
    angle = np.radians(degrees)
    rotation = np.array([[1.0, 0.0, 0.0], [0.0, np.cos(angle), -np.sin(angle)], [0.0, np.sin(angle), np.cos(angle)]])
    return (points - pivot) @ rotation.T + pivot


def barrel_pose(barrel, rest_elevation, elevation, recoil):
    """The barrel triangles or points at a total elevation (degrees) and a recoil (tiles) along its own axis."""
    axis = np.array([0.0, np.cos(np.radians(elevation)), np.sin(np.radians(elevation))])
    return tilted(barrel, TRUNNION, elevation - rest_elevation) - recoil * axis


def frame(model):
    """(base triangles, turret, barrel, the state's yaw, the state's barrel tilt): the turret and barrel turned back to yaw 0."""
    by_part = model.triangles_by_part()
    yaw = layout.own_hinge(model.wear, "turret")
    base = np.concatenate([triangles for name, triangles in by_part.items() if name not in GROUP])
    turret, barrel = (sweep.turned(by_part[name], TURRET_AXIS, -yaw) for name in GROUP)
    return base, turret, barrel, yaw, layout.own_hinge(model.wear, "barrel")


def elevations(rest):
    low, high = rest + layout.ELEVATION[0], rest + layout.ELEVATION[1]
    return low, rest, high


def near_base(base, reach, lowest):
    """The base triangles that can meet a mover: within `reach` of the axis in plan and not wholly under `lowest`."""
    low, high = base.min(axis=1), base.max(axis=1)
    nearest = np.clip(0.0, low[:, :2], high[:, :2])
    close = np.hypot(nearest[:, 0], nearest[:, 1]) <= reach + sweep.TOUCH
    return base[close & (high[:, 2] >= lowest - sweep.TOUCH)]


def poses(rest):
    """(label, elevation, recoil, yaw step): every combination at 5 degrees, the lowest, rest and highest barrel at 1 degree."""
    low, middle, high = elevations(rest)
    coarse = [(f"elevation {e:g} recoil {r:g}", e, r, COARSE_STEP) for e in (low, middle, high) for r in (0.0, layout.RECOIL)]
    fine = [(f"elevation {e:g} recoil {r:g}", e, r, FINE_STEP) for e, r in ((low, 0.0), (middle, 0.0), (high, layout.RECOIL))]
    return coarse + fine


def reach(points):
    return float(np.hypot(points[:, 0], points[:, 1]).max())


def swing_problems(model):
    """The turret and barrel meet no base triangle at any yaw, and stay inside the footprint."""
    if not all(name in model.parts for name in GROUP):
        return []
    base, turret, barrel, yaw, rest = frame(model)
    problems = []
    for label, elevation, recoil, step in poses(rest):
        mover = np.concatenate([turret, barrel_pose(barrel, rest, elevation, recoil)])
        if reach(mover.reshape(-1, 3)) > layout.HALF + REACH_TOLERANCE:
            problems.append(f"swing at {label} reaches {reach(mover.reshape(-1, 3)):.3f}, outside the footprint {layout.HALF}")
        near = near_base(base, layout.HALF, mover[:, :, 2].min())
        hits = {delta: sweep.crossings(sweep.turned(mover, TURRET_AXIS, yaw + delta), near) for delta in range(0, 360, step)}
        bad = [delta for delta, count in hits.items() if count]
        if bad:
            problems.append(f"swing at {label}, {step} degree steps: crossings at yaw +{bad[:6]} of {len(bad)} ({sum(hits.values())} in all)")
    return problems


def inside_port(points):
    """Points ahead of the pocket bottom and, where they are inside the front plane, within the port rectangle (the port wall and a margin inside)."""
    bottom = layout.TURRET_FRONT - layout.PORT_DEPTH
    deep = points[points[:, 1] < layout.TURRET_FRONT]
    inner = layout.PORT_WALL + PORT_MARGIN
    bad = (np.abs(deep[:, 0]) > layout.PORT_HALF_X - inner) | (deep[:, 2] < layout.PORT_Z[0] + inner) | (deep[:, 2] > layout.PORT_Z[1] - inner)
    return int(bad.sum()) + int((points[:, 1] < bottom + PORT_MARGIN).sum())


def gun_problems(model):
    """At every degree of tilt and centimetre of recoil the barrel crosses no turret triangle and runs inside the gun port."""
    if not all(name in model.parts for name in GROUP):
        return []
    _, turret, barrel, _, rest = frame(model)
    points = travel.surface_points(barrel)
    problems = []
    low, _, high = elevations(rest)
    for elevation in np.arange(low, high + ELEVATION_STEP / 2, ELEVATION_STEP):
        for recoil in np.linspace(0.0, layout.RECOIL, RECOIL_STEPS):
            crossed = sweep.crossings(barrel_pose(barrel, rest, elevation, recoil), turret)
            outside = inside_port(barrel_pose(points, rest, elevation, recoil))
            if crossed or outside:
                problems.append(f"barrel at elevation {elevation:g} recoil {recoil:.2f}: {crossed} crossings with the turret, {outside} points outside the gun port")
    return problems


def yawed(by_part, delta):
    """The parts with the turret and the barrel turned a further `delta` degrees about the collar axis."""
    return {name: sweep.turned(triangles, TURRET_AXIS, delta) if name in GROUP else triangles for name, triangles in by_part.items()}


def floating_problems(model):
    """At several yaws every part is seated on its supports and every welded piece reaches the ground."""
    problems = []
    by_part = model.triangles_by_part()
    if not all(name in by_part for name in GROUP):
        return problems
    for delta in SEAT_YAWS:
        turned = yawed(by_part, delta)
        found = support.seat_problems(turned, layout.SUPPORTS) + support.connectivity_problems(turned, layout.GUIDED)
        problems += [f"yaw +{delta}: {problem}" for problem in found]
    return problems


def posed_soups(model):
    """(label, all triangles) with the turret and barrel in the extreme poses, for the seal."""
    if not all(name in model.parts for name in GROUP):
        return []
    base, turret, barrel, yaw, rest = frame(model)
    out = []
    for delta, elevation, recoil in POSED_EXTREMES:
        mover = np.concatenate([turret, barrel_pose(barrel, rest, rest + elevation, recoil)])
        out.append((f"yaw +{delta} tilt {elevation:g} recoil {recoil:g}", np.concatenate([base, sweep.turned(mover, TURRET_AXIS, yaw + delta)])))
    return out


def working_problems(model):
    return swing_problems(model) + gun_problems(model) + floating_problems(model)
