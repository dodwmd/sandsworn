"""Clearance of the soft parts through the clips: the mantle hem and the TEAM cloth are never cut by, or pressed on, another part.

The mantle hem is the near-vertical wall of the mantle (normal z under 0.3, its tape edge). In the rest pose and in every walk
and fire pose it keeps `RIM_CLEARANCE` from every other part except the arms and the rifle, whose sleeves emerge under the cape.
The wreck has a scorched stub and no coat to clear, so the hem rule covers the living states only. TEAM triangles (vertex
colour R) are never cut by a triangle of another part, so no coat, arm or pack edge shows through a TEAM panel.
"""

import numpy as np

import tess_infantry_mesh as mesh

RIM_CLEARANCE = 0.015
RIM_NORMAL_Z = 0.3
RIM_PART = "mantle"
RIM_EXEMPT = ("arm_L", "arm_R", "rifle")


def unit_normals(triangles):
    cross = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    return cross / np.maximum(np.linalg.norm(cross, axis=1, keepdims=True), 1e-12)


def hem_wall(triangles):
    return triangles[np.abs(unit_normals(triangles)[:, 2]) < RIM_NORMAL_Z]


def others(soup, name, skip=()):
    chosen = [triangles for part, triangles in soup.items() if part != name and part not in skip]
    return np.concatenate(chosen) if chosen else np.zeros((0, 3, 3))


def rim_problems(soup, label, wear):
    if RIM_PART not in soup or wear == 0:
        return []
    rim, rest = hem_wall(soup[RIM_PART]), others(soup, RIM_PART, RIM_EXEMPT)
    if not len(rim) or mesh.bounds_gap(rim, rest) > RIM_CLEARANCE:
        return []
    distance = mesh.gap(rim, rest)
    return [f"{label}: the mantle hem is {distance:.4f} from another part, under {RIM_CLEARANCE}"] if distance < RIM_CLEARANCE else []


def team_cut_problems(soup, team, label):
    problems = []
    for name, triangles in soup.items():
        panel = triangles[team[name]]
        cuts = mesh.crossings(panel, others(soup, name)) + mesh.crossings(others(soup, name), panel)
        if cuts:
            problems.append(f"{label}: {cuts} edges cut the TEAM cloth of {name}")
    return problems


def clearance_problems(soup, team, label, wear):
    return rim_problems(soup, label, wear) + team_cut_problems(soup, team, label)
