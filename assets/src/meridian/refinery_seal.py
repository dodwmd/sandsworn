"""Seal check on a refinery triangle soup: no ray from the RTS camera may see the inside of the model.

A ray that meets a back face before any front face has passed through a hole in the outside skin. Two families of rays, both
resolved by structure_seal: parallel rays from 16 azimuths at 4, 5, 7, 10, 15, 30 and 45 degrees above the ground on a 0.005 tile
grid, and the RTS perspective camera at 14, 22 and 48 tiles (30 degrees, 0.8 rad field of view, 16:9) with the model at the
centre, the top and bottom edge and the side edges of the screen, from 8 azimuths, on a 0.01 tile grid at the model. Points are
source axes (x, y, z up).
"""

import math

import numpy as np

import structure_seal as raster

ELEVATIONS = (4, 5, 7, 10, 15, 30, 45)
AZIMUTHS = 16
PARALLEL_SPACING, PERSPECTIVE_SPACING = 0.005, 0.01
CAMERA_DISTANCES = (14.0, 22.0, 48.0)
CAMERA_AZIMUTHS = 8
CAMERA_ELEVATION, CAMERA_FOV, ASPECT = 30.0, 0.8, 16 / 9
SCREEN_SPOTS = ((0, 0), (0, 0.92), (0, -0.92), (0.92, 0), (-0.92, 0), (0.92, 0.92), (-0.92, 0.92))


def parallel_directions(elevation_degrees):
    elevation = math.radians(elevation_degrees)
    angles = np.arange(AZIMUTHS) * 2 * np.pi / AZIMUTHS
    towards_camera = np.c_[np.cos(elevation) * np.cos(angles), np.cos(elevation) * np.sin(angles), np.full(AZIMUTHS, np.sin(elevation))]
    return -towards_camera


def eye_offset(azimuth_degrees, spot, distance):
    """Camera position relative to the model when the model sits at screen spot (u, v) in -1..1."""
    half = math.tan(CAMERA_FOV / 2)
    yaw = math.atan(spot[0] * half * ASPECT)
    elevation = math.radians(CAMERA_ELEVATION) - math.atan(spot[1] * half)
    azimuth = math.radians(azimuth_degrees) + yaw
    reach = distance / math.cos(yaw) / math.cos(math.atan(spot[1] * half))
    return reach * np.array([math.sin(azimuth) * math.cos(elevation), -math.cos(azimuth) * math.cos(elevation), math.sin(elevation)])


def parallel_problems(triangles):
    problems = []
    for elevation in ELEVATIONS:
        for index, direction in enumerate(parallel_directions(elevation)):
            view = raster.parallel_view(direction)._replace(spacing=PARALLEL_SPACING)
            count, spots = raster.view_defects(triangles, view)
            if count:
                problems.append(f"{count} pixels see the inside of the model from azimuth {index * 360 // AZIMUTHS}, elevation {elevation}, e.g. at {[s.tolist() for s in spots]}")
    return problems


def perspective_problems(triangles):
    centre = (triangles.reshape(-1, 3).min(axis=0) + triangles.reshape(-1, 3).max(axis=0)) / 2
    centred = triangles - centre
    problems = []
    for distance in CAMERA_DISTANCES:
        for azimuth in range(0, 360, 360 // CAMERA_AZIMUTHS):
            for spot in SCREEN_SPOTS:
                offset = eye_offset(azimuth, spot, distance)
                reach = float(np.linalg.norm(offset))
                view = raster.perspective_view(-offset / reach, reach)._replace(spacing=PERSPECTIVE_SPACING / reach)
                count, _ = raster.view_defects(centred, view)
                if count:
                    problems.append(f"{count} pixels see the inside of the model from the RTS camera at {distance:.0f} tiles, azimuth {azimuth}, screen spot {spot}")
    return problems


def seal_problems(triangles):
    return parallel_problems(triangles) + perspective_problems(triangles)
