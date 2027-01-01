"""Width of each TEAM panel across the cloth (chapter 00 2.3: no stripe under 0.10 tile, infantry patch at least 0.12 x 0.12).

The width of a panel is twice the largest distance from a point of the panel to the panel's own boundary (the diameter of the
largest circle that fits in it), so a bowed or conical band is measured along the cloth and not by its bounding box. Points are
the corners, edge midpoints and centres of the TEAM triangles; the boundary is every edge that has no TEAM triangle of the same
part on its other side.
"""

import numpy as np

import tess_infantry_mesh as mesh

MIN_WIDTH = 0.12
WIDTH_SLACK = 0.005
KEY_DECIMALS = 4


def edge_key(a, b):
    first, second = (tuple(np.round(p, KEY_DECIMALS)) for p in (a, b))
    return (first, second) if first <= second else (second, first)


def boundary_edges(panel):
    """(k, 2, 3) edges used by exactly one TEAM triangle."""
    seen = {}
    for tri in panel:
        for a, b in ((0, 1), (1, 2), (2, 0)):
            key = edge_key(tri[a], tri[b])
            seen.setdefault(key, []).append((tri[a], tri[b]))
    return np.array([edges[0] for edges in seen.values() if len(edges) == 1])


def sample_panel(panel):
    centres = panel.mean(axis=1)
    midpoints = np.concatenate([(panel[:, a] + panel[:, b]) / 2 for a, b in ((0, 1), (1, 2), (2, 0))])
    return np.concatenate([panel.reshape(-1, 3), midpoints, centres])


def panel_width(panel):
    edges = boundary_edges(panel)
    points = sample_panel(panel)
    distance = mesh.point_segment_distance(points[:, None, :], edges[None, :, 0], edges[None, :, 1]).min(axis=1)
    return float(2 * distance.max())


def width_problems(soup, team, parts, label):
    problems = []
    for name in parts:
        panel = soup[name][team[name]]
        width = panel_width(panel) if len(panel) else 0.0
        print(f"TEAM_WIDTH {label} {name} {width:.3f}")
        if width < MIN_WIDTH - WIDTH_SLACK:
            problems.append(f"{label}: the TEAM panel of {name} is {width:.3f} across, under {MIN_WIDTH}")
    return problems
