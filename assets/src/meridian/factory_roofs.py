"""Seating check on the factory roof sections of one GLB (plain Python with numpy, no Blender).

Every present roof section has an underside plane. The wall tops beneath it (walls and the gate header, by plan column) must
touch that plane, and two neighbouring sections must meet at their shared edge at the same height, so no section floats, sinks
or opens a slot into the hall, in any state.
"""

import numpy as np

SEAT_TOLERANCE = 0.002
DOWN = -0.9
COLUMN_DECIMALS = 4
EDGE_EPS = 1e-6


class Underside:
    """The plane and the plan footprint of a roof section's lower face."""

    def __init__(self, triangles):
        normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
        areas = np.linalg.norm(normals, axis=1)
        facing = normals[:, 2] / np.maximum(areas, 1e-12) < DOWN
        largest = np.argmax(np.where(facing, areas, 0.0))
        self.unit, self.anchor = normals[largest] / areas[largest], triangles[largest, 0]
        off_plane = np.abs((triangles - self.anchor) @ self.unit).max(axis=1)
        corners = triangles[facing & (off_plane < EDGE_EPS)].reshape(-1, 3)
        self.low, self.high = corners[:, :2].min(axis=0), corners[:, :2].max(axis=0)

    def height_at(self, x, y):
        return self.anchor[2] - (self.unit[0] * (x - self.anchor[0]) + self.unit[1] * (y - self.anchor[1])) / self.unit[2]

    def covers(self, x, y):
        return self.low[0] - EDGE_EPS <= x <= self.high[0] + EDGE_EPS and self.low[1] - EDGE_EPS <= y <= self.high[1] + EDGE_EPS


def undersides(model):
    by_part = model.triangles_by_part()
    return {name: Underside(by_part[name]) for name in sorted(model.parts) if name.startswith("roof_")}


def wall_columns(model):
    """Top height of the wall stock (walls and gate header) at every plan column."""
    points = np.vstack([model.verts(name) for name in ("walls", "wall_header") if name in model.parts])
    tops = {}
    for x, y, z in points:
        key = (round(x, COLUMN_DECIMALS), round(y, COLUMN_DECIMALS))
        tops[key] = max(tops.get(key, -np.inf), z)
    return tops


def seat_problems(roofs, columns):
    problems = []
    for name, roof in roofs.items():
        for (x, y), top in columns.items():
            if roof.covers(x, y) and abs(top - roof.height_at(x, y)) > SEAT_TOLERANCE:
                problems.append(f"{name} underside {roof.height_at(x, y):.3f} is off the wall top {top:.3f} at ({x:.2f}, {y:.2f})")
                break
    return problems


def joint_problems(roofs):
    ordered = sorted(roofs.items(), key=lambda item: item[1].low[0])
    problems = []
    for (left_name, left), (right_name, right) in zip(ordered, ordered[1:]):
        y, edge = (left.low[1] + left.high[1]) / 2, right.low[0]
        if abs(left.high[0] - edge) > SEAT_TOLERANCE:
            problems.append(f"{left_name} ends at x {left.high[0]:.3f} but {right_name} starts at {edge:.3f}")
        elif abs(left.height_at(edge, y) - right.height_at(edge, y)) > SEAT_TOLERANCE:
            problems.append(f"{left_name} and {right_name} meet at x {edge:.3f} at heights {left.height_at(edge, y):.3f} and {right.height_at(edge, y):.3f}")
    return problems


def roof_problems(model):
    roofs = undersides(model)
    return seat_problems(roofs, wall_columns(model)) + joint_problems(roofs) if roofs else []
