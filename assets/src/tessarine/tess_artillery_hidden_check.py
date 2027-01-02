"""Hidden-patch faces of the Tessarine artillery: every triangle on the shared hidden texel patch must be out of the game camera.

The patch carries neutral grey, so a face that a camera reaches would show it. Two readings, each rastered against the whole model
so nearer faces occlude:
  - parallel views from 16 azimuths at 4 to 15 degrees (the grazing elevations, where undersides and inner faces peek out below a
    low horizon) and at the game camera's 30 and 45 degrees: the largest area any view shows (tess_infantry_visible.view_area);
  - the perspective RTS camera (pitch 30, vertical fov 0.8, 16:9) at 14, 22 and 48 tiles with the model at nine screen positions
    (left, centre, right by bottom, middle, top) over 16 azimuths, at rest and with each beat at its far end: the pixels the patch
    triangles cover. Run `python3 tess_artillery_hidden_check.py <glb...>`.
Both must be zero.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import meridian_bulwark_tank_check as kit
import structure_seal as raster
import tess_artillery_contact_check as artillery_contact
import tess_harvester_contact_check as contact
import tess_harvester_islands as islands
import tess_harvester_pixel_check as pixels
import tess_infantry_visible as visible

AREA_MAX = 1e-9  # tile^2, float noise only
ELEVATIONS = (4, 6, 8, 10, 12, 15, 30, 45)
DISTANCES = (14.0, 22.0, 48.0)
SCREEN_POSITIONS = tuple((x, y) for y in (-1.0, 0.0, 1.0) for x in (-1.0, 0.0, 1.0))
AZIMUTHS = 16
CAMERA_PITCH, CAMERA_FOV, ASPECT = np.radians(30.0), 0.8, 16 / 9
SPACING = 0.01


def directions():
    for elevation in np.radians(ELEVATIONS):
        for angle in np.arange(visible.AZIMUTHS) * 2 * np.pi / visible.AZIMUTHS:
            yield -np.array([np.cos(elevation) * np.cos(angle), np.cos(elevation) * np.sin(angle), np.sin(elevation)])


def hidden_visible_area(glb):
    """Largest area, over the parallel views, that the triangles whose UV corners all lie on the hidden patch show to one view."""
    triangles, uvs = pixels.textured_triangles(glb)
    on_patch = islands.in_hidden_patch(uvs)
    normals = visible.unit_normals(triangles)
    return max(float(visible.view_area(triangles, normals, direction)[on_patch].sum()) for direction in directions())


def chief_ray(azimuth, position):
    """Direction from the camera to a model that sits at `position` (x, y in half widths and heights, 1 = right and top edge)."""
    forward = -np.array([np.cos(CAMERA_PITCH) * np.cos(azimuth), np.cos(CAMERA_PITCH) * np.sin(azimuth), np.sin(CAMERA_PITCH)])
    side, up = raster.screen_basis(forward)
    half = np.tan(CAMERA_FOV / 2)
    ray = forward + position[0] * half * ASPECT * side + position[1] * half * up
    return ray / np.linalg.norm(ray)


def perspective_views():
    """(label, view) for every distance, screen position and azimuth; the optical axis is the chief ray, which sees the model the same way."""
    for distance in DISTANCES:
        for position in SCREEN_POSITIONS:
            for angle in np.arange(AZIMUTHS) * 2 * np.pi / AZIMUTHS:
                view = raster.perspective_view(chief_ray(angle, position), distance)
                yield f"{distance:g} tiles, screen position {position}, azimuth {np.degrees(angle):.0f}", view._replace(spacing=view.spacing * SPACING / raster.SPACING)


def nearest_triangle(triangles, view):
    """(height, width) index of the nearest triangle under each pixel, -1 where none."""
    flat = view.project(triangles.reshape(-1, 3)).reshape(-1, 3, 3)
    origin = flat[:, :, :2].reshape(-1, 2).min(axis=0) - view.spacing * raster.GRID_PHASE
    extent = flat[:, :, :2].reshape(-1, 2).max(axis=0) - origin
    shape = (int(extent[1] / view.spacing) + 2, int(extent[0] / view.spacing) + 2)
    depth, ids = np.full(shape, np.inf), np.full(shape, -1)
    for index, tri in enumerate(flat):
        covered = raster.covered_pixels(tri, origin, shape, view.spacing)
        if covered is None:
            continue
        rows, cols, z = covered
        nearer = z < depth[rows, cols]
        depth[rows[nearer], cols[nearer]] = z[nearer]
        ids[rows[nearer], cols[nearer]] = index
    return ids


def hidden_pixels(triangles, on_patch):
    """(pixel count, label of the worst view) of the hidden-patch triangles over every perspective view."""
    worst = (0, "none")
    for label, view in perspective_views():
        ids = nearest_triangle(triangles, view)
        count = int(on_patch[ids[ids >= 0]].sum())
        worst = max(worst, (count, label))
    return worst


def posed_soups(glb):
    """(pose label, triangle soup) at rest and with every beat at both ends of its travel."""
    parts = contact.part_triangles(glb)
    yield "rest", np.concatenate(list(parts.values()))
    for name, pose_list in artillery_contact.beat_poses(glb).values():
        members = set(artillery_contact.group_names(glb, name))
        for label, matrix in (pose_list[0], pose_list[-1]):
            yield label, np.concatenate([contact.posed(v, matrix) if k in members else v for k, v in parts.items()])


def main():
    failed = False
    for path in sys.argv[1:]:
        glb = kit.Glb(path)
        _, uvs = pixels.textured_triangles(glb)
        on_patch = islands.in_hidden_patch(uvs)
        for label, soup in posed_soups(glb):
            count, where = hidden_pixels(soup, on_patch)
            print(f"{'FAIL' if count else 'PASS'} hidden {os.path.basename(path)} {label}: {count} patch pixels in the worst of {len(DISTANCES) * len(SCREEN_POSITIONS) * AZIMUTHS} perspective views ({where})", flush=True)
            failed = failed or bool(count)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
