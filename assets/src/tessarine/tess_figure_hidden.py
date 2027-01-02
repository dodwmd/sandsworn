"""Hidden-patch faces that a camera reaches (numpy only): a triangle mapped to the shared hidden texel patch must never be the nearest surface.

The patch carries neutral grey, so a face on it that any RTS camera sees shows that grey. Each view is rastered into two depth
buffers, one for the hidden-patch triangles and one for the rest; a pixel is a fault when the hidden one is nearer by more than
the depth epsilon. Views are the seal views of tess_infantry_seal: parallel rays at grazing and game elevations from 16 azimuths,
and the RTS perspective camera at the near, default and far zoom. Points are source axes (x, y, z up).
"""

import numpy as np

import structure_seal as raster
import tess_infantry_maps_check as maps
import tess_infantry_seal as seal
import tess_infantry_value as value

ELEVATIONS = (4, 7, 10, 15, 30, 45)
PIXELS_MAX = 0


def hidden_flags(glb):
    """World triangles (n, 3, 3), a hidden-patch flag per triangle and the owning part name per triangle."""
    patch = maps.patch_mask()
    triangles, flags, owners = [], [], []
    for name, node in glb.parts().items():
        rows, columns = value.texel_positions(maps.triangle_uvs(glb, node)[0])
        tris = glb.world_vertices(node)[glb.triangles(node)]
        triangles.append(tris)
        flags.append(patch[rows[:, 0], columns[:, 0]])
        owners += [name] * len(tris)
    return np.concatenate(triangles), np.concatenate(flags), np.array(owners)


def views():
    """(label, view) of every swept camera."""
    for elevation in ELEVATIONS:
        for index, direction in enumerate(seal.directions(elevation)):
            yield f"parallel {elevation} deg az{index}", seal.fine(raster.parallel_view(direction))
    for distance in seal.CAMERA_DISTANCES:
        for index, direction in enumerate(seal.directions(seal.CAMERA_PITCH_DEGREES)):
            yield f"RTS camera {distance:g} tiles az{index}", seal.fine(raster.perspective_view(direction, distance))


def depth_buffers(triangles, hidden, view):
    """(nearest hidden depth, nearest other depth, the id of the triangle nearest among the hidden ones) per pixel."""
    flat = view.project(triangles.reshape(-1, 3)).reshape(-1, 3, 3)
    origin = flat[:, :, :2].reshape(-1, 2).min(axis=0) - view.spacing * raster.GRID_PHASE
    extent = flat[:, :, :2].reshape(-1, 2).max(axis=0) - origin
    shape = (int(extent[1] / view.spacing) + 2, int(extent[0] / view.spacing) + 2)
    hidden_depth, other_depth = np.full(shape, np.inf), np.full(shape, np.inf)
    hidden_id = np.full(shape, -1)
    for index, (tri, is_hidden) in enumerate(zip(flat, hidden)):
        covered = raster.covered_pixels(tri, origin, shape, view.spacing)
        if covered is None:
            continue
        rows, cols, depth = covered
        depth = view.depth(depth)
        if is_hidden:
            nearer = depth < hidden_depth[rows, cols]
            hidden_depth[rows[nearer], cols[nearer]] = depth[nearer]
            hidden_id[rows[nearer], cols[nearer]] = index
        else:
            np.minimum.at(other_depth, (rows, cols), depth)
    return hidden_depth, other_depth, hidden_id


def seen_hidden_triangles(triangles, hidden, view):
    """Ids of the hidden-patch triangles that are the nearest surface at some pixel, one entry per pixel."""
    hidden_depth, other_depth, hidden_id = depth_buffers(triangles, hidden, view)
    return hidden_id[hidden_depth < other_depth - raster.DEPTH_EPS]


def hidden_problems(triangles, hidden, owners, label):
    """One line per state: the views that show a hidden-patch face, the worst view, and the parts that own the faces."""
    centred = triangles - np.array([0.0, 0.0, seal.MODEL_CENTRE_Z])
    total, worst, seen_by_part = 0, (0, ""), {}
    for view_label, view in views():
        ids = seen_hidden_triangles(centred, hidden, view)
        total += len(ids)
        worst = max(worst, (len(ids), view_label))
        for part in owners[ids]:
            seen_by_part[part] = seen_by_part.get(part, 0) + 1
    print(f"HIDDEN_SEEN {label} {total} pixels over {sum(1 for _ in views())} views, worst {worst[0]} ({worst[1]}), parts {seen_by_part}")
    return [f"{label}: hidden-patch faces are the nearest surface at {total} pixels (worst {worst[0]} at {worst[1]}), parts {sorted(seen_by_part)}"] if total > PIXELS_MAX else []
