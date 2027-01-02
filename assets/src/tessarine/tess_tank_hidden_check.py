"""Hidden-patch faces of the Tessarine medium tank: every triangle on the shared hidden texel patch must be out of every RTS view.

The patch carries neutral grey, so a face that a camera reaches would show it. The camera-visible area of those triangles
(tess_infantry_visible weights) must be zero at the 30 and 45 degree views, and at the grazing views that reach the top of
the frame (4 to 15 degrees above the ground) with the rear cloth at rest and swung to the end of its beat.
"""

import numpy as np

import meridian_bulwark_tank_check as kit
import tess_harvester_islands as islands
import tess_harvester_pixel_check as pixels
import tess_infantry_visible as visible
import tess_tank_contact_check as tank_contact
import tess_tank_states as states

AREA_MAX = 1e-9  # tile^2, float noise only
GRAZING_ELEVATIONS = (4, 7, 10, 15)


def directions(elevation):
    lift = np.radians(elevation)
    angles = np.arange(visible.AZIMUTHS) * 2 * np.pi / visible.AZIMUTHS
    return [-np.array([np.cos(lift) * np.cos(a), np.cos(lift) * np.sin(a), np.sin(lift)]) for a in angles]


def hidden_area_at(triangles, uvs, elevation):
    """Camera-visible area of the triangles on the hidden patch, averaged over the azimuths at one elevation."""
    normals = visible.unit_normals(triangles)
    hidden = islands.in_hidden_patch(uvs)
    total = sum(visible.view_area(triangles, normals, d)[hidden].sum() for d in directions(elevation))
    return float(total / visible.AZIMUTHS)


def hidden_visible_area(glb):
    """Camera-visible area of the triangles whose UV corners all lie on the hidden patch, at the 30 and 45 degree views."""
    triangles, uvs = pixels.textured_triangles(glb)
    return float(visible.visible_area(triangles)[islands.in_hidden_patch(uvs)].sum())


def swung_triangles(glb):
    """World triangles and UV corners with the rear cloth at the far end of its swing."""
    _, matrix = tank_contact.swing_poses(glb)[0]
    members = {glb.named(name) for name in tank_contact.group_names(glb, "rear_cloth")}
    tris, uvs = [], []
    for index in glb.mesh_nodes():
        prim = glb.doc["meshes"][glb.nodes[index]["mesh"]]["primitives"][0]
        uvs.append(glb.accessor(prim["attributes"]["TEXCOORD_0"])[glb.accessor(prim["indices"]).reshape(-1, 3)])
        world = kit.world_triangles(glb, index)
        tris.append(kit.transform_points(matrix, world.reshape(-1, 3)).reshape(-1, 3, 3) if index in members else world)
    return np.concatenate(tris), np.concatenate(uvs)


def grazing_areas(glb):
    """{label: hidden-patch area seen} per grazing elevation, at rest and with the rear cloth swung when the state has one."""
    views = {"rest": pixels.textured_triangles(glb)}
    if glb.has(states.PREFIX + "rear_cloth"):
        views["swung"] = swung_triangles(glb)
    return {f"{elevation} deg {label}": hidden_area_at(*view, elevation) for label, view in views.items() for elevation in GRAZING_ELEVATIONS}
