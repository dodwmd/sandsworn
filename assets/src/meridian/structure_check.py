"""GLB checks shared by every structure check script (plain Python with numpy, no Blender): node tree, anchors, pivots, wreck TEAM colour.

Each takes the parsed `slab_works_check.Model` and the structure's own tables (parents, anchor hosts, reach, smoke states), so a
structure check keeps only its names and calls these. Glb axes are converted to source axes by the model (x width, y forward, z up).
"""

import numpy as np

import barracks_png as texture
import slab_works_check as base

TOLERANCE = base.TOLERANCE
WRECK_TEAM_SPREAD = 0.03


def tree_problems(model, prefix, parent_of, anchor_hosts):
    """Every part hangs under its declared parent (or the root) and every anchor under its host part."""
    problems = []
    for name in model.parts:
        expected = parent_of.get(name)
        expected = expected if expected in model.parts else None
        got = model.parent_name(prefix + name)
        if got != (prefix + expected if expected else None):
            problems.append(f"{name}: parent {got}, expected {expected}")
    for anchor, host in anchor_hosts.items():
        if anchor in model.index and model.parent_name(anchor) != prefix + host:
            problems.append(f"{anchor}: parent {model.parent_name(anchor)}, expected {prefix + host}")
    return problems


def anchor_problems(model, anchor_hosts, reach, smoke, hosted):
    """Anchors lie near their host's geometry, smoke anchors exist in their states only, hosted anchors follow their host."""
    problems = []
    for anchor, distance in reach.items():
        if anchor not in model.index:
            continue
        host = anchor_hosts[anchor]
        if host not in model.parts:
            problems.append(f"{anchor}: host {host} is gone")
            continue
        point = base.to_blender(model.matrices[model.index[anchor]][:3, 3][None, :])[0]
        points = model.verts(host)
        if np.any(point < points.min(axis=0) - distance) or np.any(point > points.max(axis=0) + distance):
            problems.append(f"{anchor}: {np.linalg.norm(points - point, axis=1).min():.3f} from the vertices of {host}, outside its box by more than {distance}")
    for anchor, wears in smoke.items():
        if (anchor in model.index) != (model.wear in wears):
            problems.append(f"{anchor}: present={anchor in model.index}, expected {model.wear in wears}")
    for anchor, host in hosted:
        if (host in model.parts) != (anchor in model.index):
            problems.append(f"{anchor}: present={anchor in model.index} but {host} present={host in model.parts}")
    return problems


def pivot_problems(model, rest, reshaped, spawned):
    """A rigid part keeps its pivot distance to every vertex of the wear 100 part; a reshaped or new part keeps the pivot on it."""
    problems = []
    for name in model.parts:
        if name.startswith(spawned):
            continue
        pivot, points = model.pivot(name), model.verts(name)
        if name.startswith(reshaped) or name not in rest.parts:
            if np.any(pivot < points.min(axis=0) - TOLERANCE) or np.any(pivot > points.max(axis=0) + TOLERANCE):
                problems.append(f"{name}: pivot outside the part")
            continue
        now, then = base.distances(points, pivot), base.distances(rest.verts(name), rest.pivot(name))
        if any(np.abs(then - d).min() > TOLERANCE for d in now):
            problems.append(f"{name}: pivot is off its joint")
    return problems


def wreck_team_problems(model, luminance_limit):
    """The wreck's TEAM texels are scorched neutral grey: dark and with no channel difference."""
    if model.wear != 0:
        return []
    found = texture.team_luminance(model)
    if found is None:
        return ["the wreck has no TEAM part to grey out"]
    luminance, spread = found
    print(f"WRECK_TEAM luminance={luminance:.3f} spread={spread:.3f}")
    problems = [f"wreck TEAM luminance {luminance:.3f} above {luminance_limit}"] if luminance > luminance_limit else []
    return problems + ([f"wreck TEAM texels differ by {spread:.3f} between channels"] if spread > WRECK_TEAM_SPREAD else [])


def parts_only_disappear(models, order):
    """A part that is gone in one state is gone in every later one."""
    problems, gone = [], set()
    for wear in order:
        model = models[wear]
        problems += [f"wear {wear}: {name} comes back" for name in gone if name in model.parts]
        gone |= {name for name in models[order[0]].parts if name not in model.parts}
    return problems
