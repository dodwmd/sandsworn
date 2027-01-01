"""Seal check on a structure triangle soup: no ray from the RTS camera may see the inside of the model.

A ray that meets a back face before any front face has passed through a hole in the outside skin (an open plinth, a missing
riser, a gap under a wall, an open underside of a moved part). Two families of rays, both resolved by structure_seal:
parallel rays from 16 azimuths at 7, 10, 15, 30 and 45 degrees above the ground, and the RTS perspective camera (22 tiles,
30 degrees, 0.8 rad vertical field of view, 16:9) with the model at the centre, the top and bottom edge and the side edges of
the screen, from 8 azimuths. The perspective rays are made parallel by the projective map (x, y, z) -> (x / z, y / z, -1 / z),
which keeps lines, planes and winding. Points are source axes (x, y, z up).
"""

import math

import numpy as np

import structure_seal as raster

ELEVATIONS = (7, 10, 15, 30, 45)
AZIMUTHS = 16
CAMERA_AZIMUTHS = 8
CAMERA_DISTANCE, CAMERA_ELEVATION, CAMERA_FOV, ASPECT = 22.0, 30.0, 0.8, 16 / 9
SCREEN_SPOTS = ((0, 0), (0, 0.92), (0, -0.92), (0.92, 0), (-0.92, 0), (0.92, 0.92), (-0.92, 0.92))
DOWN_AXIS = np.array([1.0, 0.0, 0.0])


def parallel_directions(elevation_degrees):
    elevation = math.radians(elevation_degrees)
    angles = np.arange(AZIMUTHS) * 2 * np.pi / AZIMUTHS
    towards_camera = np.c_[np.cos(elevation) * np.cos(angles), np.cos(elevation) * np.sin(angles), np.full(AZIMUTHS, np.sin(elevation))]
    return -towards_camera


def eye_offset(azimuth_degrees, spot):
    """Camera position relative to the model when the model sits at screen spot (u, v) in -1..1."""
    half = math.tan(CAMERA_FOV / 2)
    yaw = math.atan(spot[0] * half * ASPECT)
    elevation = math.radians(CAMERA_ELEVATION) - math.atan(spot[1] * half)
    azimuth = math.radians(azimuth_degrees) + yaw
    distance = CAMERA_DISTANCE / math.cos(yaw) / math.cos(math.atan(spot[1] * half))
    return distance * np.array([math.sin(azimuth) * math.cos(elevation), -math.cos(azimuth) * math.cos(elevation), math.sin(elevation)])


def camera_axes(eye, target):
    forward = (target - eye) / np.linalg.norm(target - eye)
    side = np.cross(forward, (0.0, 0.0, 1.0))
    side /= np.linalg.norm(side)
    return forward, side, np.cross(side, forward)


def perspective_soup(triangles, eye, target):
    """The triangles mapped so that rays through `eye` run along +x; winding is kept."""
    forward, side, up = camera_axes(eye, target)
    rel = triangles.reshape(-1, 3) - eye
    depth, right, high = rel @ forward, rel @ side, rel @ up
    scale = CAMERA_DISTANCE / depth
    return np.c_[-CAMERA_DISTANCE * scale, -right * scale, high * scale].reshape(-1, 3, 3)


def parallel_problems(triangles):
    problems = []
    for elevation in ELEVATIONS:
        for index, direction in enumerate(parallel_directions(elevation)):
            count, spots = raster.view_defects(triangles, raster.parallel_view(direction))
            if count:
                problems.append(f"{count} pixels see the inside of the model from azimuth {index * 360 // AZIMUTHS}, elevation {elevation}, e.g. at {[s.tolist() for s in spots]}")
    return problems


def perspective_problems(triangles):
    centre = (triangles.reshape(-1, 3).min(axis=0) + triangles.reshape(-1, 3).max(axis=0)) / 2
    problems = []
    for azimuth in range(0, 360, 360 // CAMERA_AZIMUTHS):
        for spot in SCREEN_SPOTS:
            count, _ = raster.view_defects(perspective_soup(triangles, centre + eye_offset(azimuth, spot), centre), raster.parallel_view(DOWN_AXIS))
            if count:
                problems.append(f"{count} pixels see the inside of the model from the RTS camera at azimuth {azimuth}, screen spot {spot}")
    return problems


def seal_problems(triangles):
    return parallel_problems(triangles) + perspective_problems(triangles)
