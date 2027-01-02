"""Seal check on the barracks triangle soup: no ray may see the inside of the model, at rest and with the doors open.

A ray that meets a back face before any front face has passed through a hole in the outside skin. Two families of rays on a
0.005 tile grid, both resolved by structure_seal: parallel rays from 16 azimuths at 4, 5, 7, 10, 15, 30 and 45 degrees above the
ground, and the RTS perspective camera (pitch 30 degrees, 0.8 rad vertical field of view, 16:9) at 14, 22 and 48 tiles with the
model at the centre, the top and bottom edge and the side edges of the screen, from 8 azimuths. The perspective rays are made
parallel by the projective map (x, y, z) -> (x / z, y / z, -1 / z), which keeps lines, planes and winding. Points are source
axes (x, y, z up). Camera geometry is factory_seal's; only the distance is a parameter here.
"""

import math

import numpy as np

import factory_seal as cameras
import structure_seal as raster

ELEVATIONS = (4, 5, 7, 10, 15, 30, 45)
DISTANCES = (14.0, 22.0, 48.0)
GRID = 0.005


def eye_offset(distance, azimuth_degrees, spot):
    """Camera position relative to the model when the model sits at screen spot (u, v) in -1..1."""
    half = math.tan(cameras.CAMERA_FOV / 2)
    yaw = math.atan(spot[0] * half * cameras.ASPECT)
    elevation = math.radians(cameras.CAMERA_ELEVATION) - math.atan(spot[1] * half)
    azimuth = math.radians(azimuth_degrees) + yaw
    length = distance / math.cos(yaw) / math.cos(math.atan(spot[1] * half))
    return length * np.array([math.sin(azimuth) * math.cos(elevation), -math.cos(azimuth) * math.cos(elevation), math.sin(elevation)])


def perspective_soup(triangles, eye, target, distance):
    """The triangles mapped so that rays through `eye` run along +x; winding is kept."""
    forward, side, up = cameras.camera_axes(eye, target)
    rel = triangles.reshape(-1, 3) - eye
    depth, right, high = rel @ forward, rel @ side, rel @ up
    scale = distance / depth
    return np.c_[-distance * scale, -right * scale, high * scale].reshape(-1, 3, 3)


def parallel_problems(triangles):
    problems = []
    for elevation in ELEVATIONS:
        for index, direction in enumerate(cameras.parallel_directions(elevation)):
            count, spots = raster.view_defects(triangles, raster.parallel_view(direction)._replace(spacing=GRID))
            if count:
                problems.append(f"{count} pixels see the inside of the model from azimuth {index * 360 // cameras.AZIMUTHS}, elevation {elevation}, e.g. at {[s.tolist() for s in spots]}")
    return problems


def perspective_problems(triangles, distance):
    corners = triangles.reshape(-1, 3)
    centre = (corners.min(axis=0) + corners.max(axis=0)) / 2
    down = raster.parallel_view(cameras.DOWN_AXIS)._replace(spacing=GRID)
    problems = []
    for azimuth in range(0, 360, 360 // cameras.CAMERA_AZIMUTHS):
        for spot in cameras.SCREEN_SPOTS:
            soup = perspective_soup(triangles, centre + eye_offset(distance, azimuth, spot), centre, distance)
            count, _ = raster.view_defects(soup, down)
            if count:
                problems.append(f"{count} pixels see the inside of the model from the RTS camera at {distance:g} tiles, azimuth {azimuth}, screen spot {spot}")
    return problems


def seal_problems(triangles):
    found = parallel_problems(triangles)
    for distance in DISTANCES:
        found += perspective_problems(triangles, distance)
    return found
