"""Surface detail of the boulder high poly: stress cracks, the joint line, tafoni pits and chipped relief.

Pure numpy over vertex positions (n, 3) plus the cracks' knot paths. The high poly is displaced along its normals by
`relief` and carries `crack` and `pit` point attributes that the bake shader reads for colour. Cracks are paths of
(angle in degrees, height) knots on the standing surface; width and depth are per state: the intact boulder has fine
surface cracks (colour only) and the cracked one has deep fracture lines about 0.06 tile wide, which is 2 px at the far zoom of 27 px per tile and more at the RTS zoom.
"""

import math

import numpy as np

from boulder_shape import lerp, surface
from harvester_geo import hsh

INTACT, CRACKED = 100, 60
JOINT = ((150, 0.52), (210, 0.53), (280, 0.51), (340, 0.53), (400, 0.52), (460, 0.51), (510, 0.52))
FINE_CRACKS = (
    ((284, 0.97), (279, 0.84), (286, 0.66)),
    ((22, 0.93), (352, 0.70), (358, 0.55)),
    ((165, 0.97), (172, 0.78), (160, 0.62)),
)
DEEP_CRACKS = (
    ((248, 0.98), (252, 0.84), (246, 0.62), (250, 0.40)),
    ((206, 0.97), (212, 0.80), (202, 0.58), (208, 0.38)),
    ((268, 0.98), (272, 0.76), (266, 0.58)),
    ((12, 0.96), (8, 0.72), (14, 0.50)),
    ((100, 0.97), (106, 0.74), (98, 0.50)),
)
FINE_HALF_WIDTH, DEEP_HALF_WIDTH, JOINT_HALF_WIDTH = 0.005, 0.03, 0.006
DEEP_GROOVE, JOINT_GROOVE, PIT_DEPTH = 0.02, 0.006, 0.012
PIT_COUNT, PIT_SEED = 18, 7.0
CHIP_AMPLITUDE, FACET_AMPLITUDE, BEDDING_AMPLITUDE = 0.004, 0.012, 0.0025


def path_points(knots, seed):
    """3D polyline along the surface through the knots, subdivided with a small hashed wobble."""
    points = []
    for index, ((a0, z0), (a1, z1)) in enumerate(zip(knots, knots[1:])):
        for step in range(4):
            t = step / 4
            wobble = (hsh(index, step, seed) - 0.5) * 1.5, (hsh(index, step, seed + 1) - 0.5) * 0.02
            angle = math.radians(lerp(a0, a1, t) + wobble[0])
            points.append(tuple(surface(angle, lerp(z0, z1, t) + wobble[1])))
    last_angle, last_z = knots[-1]
    points.append(tuple(surface(math.radians(last_angle), last_z)))
    return np.array(points)


def distance_to_path(points, path):
    """Smallest distance of each point (n, 3) to the polyline `path` (m, 3)."""
    starts, ends = path[:-1], path[1:]
    along = ends - starts
    length2 = np.maximum((along**2).sum(axis=1), 1e-12)
    rel = points[:, None, :] - starts[None, :, :]
    t = np.clip((rel * along[None]).sum(axis=2) / length2[None], 0.0, 1.0)
    nearest = starts[None] + t[..., None] * along[None]
    return np.sqrt(((points[:, None, :] - nearest) ** 2).sum(axis=2)).min(axis=1)


def groove(points, paths, half_width):
    field = np.zeros(len(points))
    for path in paths:
        field = np.maximum(field, np.exp(-((distance_to_path(points, path) / half_width) ** 2)))
    return field


def crack_fields(points, wear):
    """(mask, depth): crack mask in 0..1 for colour and the groove depth in tiles, per point."""
    joint = groove(points, [path_points(JOINT, 3.0)], JOINT_HALF_WIDTH)
    if wear == CRACKED:
        deep = groove(points, [path_points(k, 10.0 + i) for i, k in enumerate(DEEP_CRACKS)], DEEP_HALF_WIDTH)
        return np.maximum(deep, joint), DEEP_GROOVE * deep + JOINT_GROOVE * joint
    fine = groove(points, [path_points(k, 20.0 + i) for i, k in enumerate(FINE_CRACKS)], FINE_HALF_WIDTH)
    return np.maximum(fine, joint), JOINT_GROOVE * joint


def pit_centres():
    centres = []
    for index in range(PIT_COUNT):
        angle = math.radians(lerp(-62.0, 62.0, hsh(index, 1.0, PIT_SEED)))
        z = lerp(0.22, 0.78, hsh(index, 2.0, PIT_SEED))
        radius = lerp(0.018, 0.034, hsh(index, 3.0, PIT_SEED))
        centres.append((*surface(angle, z), radius))
    return np.array(centres)


def pit_field(points):
    """Tafoni pits on the leeward (east) side: 0 to 1 per point, 1 at a pit centre."""
    field = np.zeros(len(points))
    for x, y, z, radius in pit_centres():
        d = np.sqrt(((points - np.array([x, y, z])) ** 2).sum(axis=1))
        field = np.maximum(field, np.clip(1.0 - (d / radius) ** 2, 0.0, 1.0))
    return field


def lattice(ix, iy, iz, seed):
    h = np.sin(ix * 127.1 + iy * 311.7 + iz * 74.7 + seed * 19.19) * 43758.5453
    return h - np.floor(h)


def smooth_noise(points, scale, seed):
    """Trilinear value noise in 0..1 with cells of 1 / scale tiles."""
    p = points * scale
    base = np.floor(p)
    f = p - base
    f = f * f * (3.0 - 2.0 * f)
    ix, iy, iz = base[:, 0], base[:, 1], base[:, 2]
    out = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                weight = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out = out + weight * lattice(ix + dx, iy + dy, iz + dz, seed)
    return out


def chipped(points):
    """Relief in tiles: broad facets, chipping and bedding strata."""
    facets = smooth_noise(points, 9.0, 1.0) - 0.5
    chips = smooth_noise(points, 38.0, 2.0) - 0.5
    bedding = np.sin(points[:, 2] * 52.0 + smooth_noise(points, 6.0, 3.0) * 6.0)
    return FACET_AMPLITUDE * 2 * facets + CHIP_AMPLITUDE * 2 * chips + BEDDING_AMPLITUDE * bedding


def relief(points, wear):
    """(displacement along the normal, crack mask, pit mask) for the high-poly vertices."""
    mask, depth = crack_fields(points, wear)
    pits = pit_field(points)
    return chipped(points) - depth - PIT_DEPTH * pits, mask, pits
