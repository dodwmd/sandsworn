"""Check the exported Bulwark Tank GLBs: asset rules, node tree, turret swing clearance and barrel recoil.

python3 meridian_bulwark_tank_check.py <glb> [<glb> ...]            (needs numpy only; no Blender)
python3 meridian_bulwark_tank_check.py --team <glb> [<glb> ...]     TEAM pixel share table instead of the checks

The TEAM table rasterises the GLB triangles (z-buffer, pixel centres, COLOR_0 R above 0.5 is TEAM) from the RTS camera:
30 degrees elevation, 0.8 rad vertical field of view, distance 22 tiles, 1920 x 1080, azimuth 0 = from the rear.

Prints one CHECK line per rule and per GLB, then CHECK_OK or CHECK_FAILED. Coordinates are converted from glTF
(Y up) back to the model frame (Z up, +Y forward). The turret group (turret node and its mesh descendants) is
turned about the turret node's own Z axis through its origin in 5 degree steps over 0..355; no turret vertex may end
up inside any other mesh node (vertical ray parity on its triangles, 3 mm margin). The barrel node's local -Y must
equal the barrel axis, and the muzzle anchor must be a child of the barrel so it follows recoil.
"""

import json
import struct
import sys

import numpy as np

MAX_TRIS = 1500
ENVELOPE = ((1.6, 1.9), (0.9, 1.1), (0.65, 0.90))
SWEEP_STEP = 5
INSIDE_MARGIN = 0.003
RECOIL = 0.12
AXIS_TOLERANCE_DEG = 1.0
PIVOT_TOLERANCE = 0.006
GLTF_TO_MODEL = np.array([[1.0, 0, 0, 0], [0, 0, -1.0, 0], [0, 1.0, 0, 0], [0, 0, 0, 1.0]])
TURRET_NODE = "bulwark_turret"
BARREL_NODE = "bulwark_barrel"
MUZZLE_NODE = "anchor_muzzle"
COMPONENT_DTYPE = {5126: np.float32, 5121: np.uint8, 5123: np.uint16, 5125: np.uint32}
NORMALISE = {5121: 255.0, 5123: 65535.0}
RTS_ELEVATION = np.radians(30)
RTS_FOV = 0.8
RTS_DISTANCE = 22.0
RTS_TARGET = np.array([0.0, 0.0, 0.25])
RTS_SIZE = (1920, 1080)
AZIMUTHS = (0, 45, 90, 135, 180, 225, 270, 315)
COMPONENT_COUNT = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


class Glb:
    def __init__(self, path):
        data = open(path, "rb").read()
        json_len = struct.unpack_from("<I", data, 12)[0]
        self.doc = json.loads(data[20 : 20 + json_len])
        bin_start = 20 + json_len + 8
        self.blob = data[bin_start:]
        self.nodes = self.doc["nodes"]
        self.parent = {child: index for index, node in enumerate(self.nodes) for child in node.get("children", [])}
        self.world = {}

    def accessor(self, index):
        acc = self.doc["accessors"][index]
        view = self.doc["bufferViews"][acc["bufferView"]]
        width = COMPONENT_COUNT[acc["type"]]
        dtype = np.dtype(COMPONENT_DTYPE[acc["componentType"]])
        stride = view.get("byteStride", width * dtype.itemsize)
        base = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        raw = np.frombuffer(self.blob, np.uint8, count=stride * acc["count"], offset=base).reshape(acc["count"], stride)
        values = raw[:, : width * dtype.itemsize].copy().view(dtype).reshape(acc["count"], width)
        return values / NORMALISE[acc["componentType"]] if acc.get("normalized") else values

    def local_matrix(self, index):
        node = self.nodes[index]
        if "matrix" in node:
            return np.array(node["matrix"]).reshape(4, 4).T
        t, r, s = node.get("translation", [0, 0, 0]), node.get("rotation", [0, 0, 0, 1]), node.get("scale", [1, 1, 1])
        m = quaternion_matrix(r)
        m[:3, :3] *= np.array(s)
        m[:3, 3] = t
        return m

    def world_matrix(self, index):
        if index not in self.world:
            local = self.local_matrix(index)
            up = self.parent.get(index)
            glt = local if up is None else self.world_matrix(up) @ local
            self.world[index] = glt
        return self.world[index]

    def model_matrix(self, index):
        return GLTF_TO_MODEL @ self.world_matrix(index) @ np.linalg.inv(GLTF_TO_MODEL)

    def named(self, name):
        return next(i for i, n in enumerate(self.nodes) if n.get("name") == name)

    def has(self, name):
        return any(n.get("name") == name for n in self.nodes)

    def local_vertices(self, index):
        """Mesh vertices in the node's own frame, model axes."""
        prim = self.doc["meshes"][self.nodes[index]["mesh"]]["primitives"][0]
        gltf = self.accessor(prim["attributes"]["POSITION"]).astype(float)
        return (GLTF_TO_MODEL[:3, :3] @ gltf.T).T

    def world_vertices(self, index):
        return transform_points(self.model_matrix(index), self.local_vertices(index))

    def mesh_nodes(self):
        return [i for i, n in enumerate(self.nodes) if "mesh" in n]

    def descendants(self, index):
        out = []
        for child in self.nodes[index].get("children", []):
            out += [child] + self.descendants(child)
        return out


def quaternion_matrix(q):
    x, y, z, w = q
    m = np.eye(4)
    m[:3, :3] = [
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ]
    return m


def transform_points(matrix, points):
    return points @ matrix[:3, :3].T + matrix[:3, 3]


def rotation_about(axis, point, degrees):
    axis = axis / np.linalg.norm(axis)
    a = np.radians(degrees)
    k = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    r = np.eye(3) + np.sin(a) * k + (1 - np.cos(a)) * (k @ k)
    m = np.eye(4)
    m[:3, :3] = r
    m[:3, 3] = point - r @ point
    return m


def png_size(data):
    return struct.unpack(">II", data[16:24])


def check_asset_rules(glb, report):
    doc = glb.doc
    prims = [p for m in doc["meshes"] for p in m["primitives"]]
    attributes = {k for p in prims for k in p["attributes"]}
    tris = sum(glb.doc["accessors"][p["indices"]]["count"] // 3 for p in prims)
    sizes = []
    for image in doc["images"]:
        view = doc["bufferViews"][image["bufferView"]]
        sizes.append(png_size(glb.blob[view.get("byteOffset", 0) : view.get("byteOffset", 0) + 24]))
    report("one material", len(doc["materials"]) == 1)
    report("attributes POSITION NORMAL TEXCOORD_0 COLOR_0 only", attributes == {"POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"})
    report("three 512 px maps", len(sizes) == 3 and all(s == (512, 512) for s in sizes))
    report(f"tris {tris} <= {MAX_TRIS}", tris <= MAX_TRIS)
    return tris


def model_bounds(glb):
    pts = np.concatenate([glb.world_vertices(i) for i in glb.mesh_nodes()])
    return pts.min(axis=0), pts.max(axis=0)


def check_envelope(glb, report):
    lo, hi = model_bounds(glb)
    width, length, height = hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]
    inside = all(a - 0.005 <= v <= b + 0.005 for v, (a, b) in zip((length, width, height), ENVELOPE))
    report(f"bbox {length:.3f} x {width:.3f} x {height:.3f} inside the heavy-vehicle envelope (row 1.90 x 1.10 x 0.75)", inside)
    report(f"base at 0 ({lo[2]:.4f})", abs(lo[2]) < 0.001)
    muzzle_y = glb.model_matrix(glb.named(MUZZLE_NODE))[1, 3]
    exhaust_y = glb.model_matrix(glb.named("anchor_exhaust_L"))[1, 3]
    report(f"+Y forward (muzzle y {muzzle_y:.3f}, exhaust y {exhaust_y:.3f})", muzzle_y > 0.4 and exhaust_y < -0.8)


def check_flat_tree(glb, report):
    group = {TURRET_NODE, "bulwark_mantlet", BARREL_NODE, "bulwark_hatch", "smoke_turret"}
    turret_children = {glb.nodes[c]["name"] for c in glb.nodes[glb.named(TURRET_NODE)].get("children", [])}
    expected = {n for n in group if n != TURRET_NODE and glb.has(n)}
    report("mantlet, barrel, hatch, smoke_turret are children of the turret", expected <= turret_children)
    barrel_children = {glb.nodes[c]["name"] for c in glb.nodes[glb.named(BARREL_NODE)].get("children", [])}
    report("anchor_muzzle is a child of the barrel", MUZZLE_NODE in barrel_children)


def turret_group(glb):
    turret = glb.named(TURRET_NODE)
    return [turret] + [i for i in glb.descendants(turret) if "mesh" in glb.nodes[i]]


def world_triangles(glb, index):
    prim = glb.doc["meshes"][glb.nodes[index]["mesh"]]["primitives"][0]
    corners = glb.world_vertices(index)[glb.accessor(prim["indices"]).reshape(-1, 3)]
    return corners


def inside_solids(points, solids):
    """Count points inside any solid: an upward ray from just above the point crosses an odd number of its triangles."""
    lifted = points + np.array([1.3e-5, 0.7e-5, INSIDE_MARGIN])
    inside = np.zeros(len(points), bool)
    for tris in solids:
        a, b, c = tris[:, 0], tris[:, 1], tris[:, 2]
        e1, e2 = (b - a)[:, :2], (c - a)[:, :2]
        det = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]
        ok = np.abs(det) > 1e-12
        rel = lifted[:, None, :2] - a[None, :, :2]
        safe = np.where(ok, det, 1.0)
        u = (rel[..., 0] * e2[:, 1] - rel[..., 1] * e2[:, 0]) / safe
        v = (rel[..., 1] * e1[:, 0] - rel[..., 0] * e1[:, 1]) / safe
        height = a[None, :, 2] + u * (b - a)[None, :, 2] + v * (c - a)[None, :, 2]
        crossing = ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (height > lifted[:, None, 2])
        inside |= crossing.sum(axis=1) % 2 == 1
    return int(inside.sum())


def static_solids(glb, moving):
    return [world_triangles(glb, i) for i in glb.mesh_nodes() if i not in moving]


def check_sweep(glb, report):
    group = turret_group(glb)
    turret_matrix = glb.model_matrix(glb.named(TURRET_NODE))
    axis, centre = turret_matrix[:3, 2], turret_matrix[:3, 3]
    cloud = np.concatenate([glb.world_vertices(i) for i in group])
    solids = static_solids(glb, set(group))
    worst = (0, 0)
    for degrees in range(0, 360, SWEEP_STEP):
        hits = inside_solids(transform_points(rotation_about(axis, centre, degrees), cloud), solids)
        worst = max(worst, (hits, degrees))
    report(f"turret turned 0..355 deg: worst {worst[0]} vertices inside hull volumes (at {worst[1]} deg)", worst[0] == 0)


def barrel_axis(glb):
    barrel = glb.named(BARREL_NODE)
    pts = glb.world_vertices(barrel)
    centred = pts - pts.mean(axis=0)
    axis = np.linalg.svd(centred, full_matrices=False)[2][0]
    anchor = glb.model_matrix(glb.named(MUZZLE_NODE))[:3, 3]
    return (axis if axis @ (anchor - pts.mean(axis=0)) > 0 else -axis), pts.mean(axis=0)


def check_recoil(glb, report):
    barrel = glb.named(BARREL_NODE)
    matrix = glb.model_matrix(barrel)
    axis, centre = barrel_axis(glb)
    node_forward = matrix[:3, 1] / np.linalg.norm(matrix[:3, 1])
    angle = np.degrees(np.arccos(np.clip(node_forward @ axis, -1, 1)))
    off_axis = np.linalg.norm(np.cross(matrix[:3, 3] - centre, axis))
    report(f"barrel node -Y vs barrel axis: {angle:.2f} deg, pivot {off_axis:.4f} off the axis", angle < AXIS_TOLERANCE_DEG and off_axis < PIVOT_TOLERANCE)
    muzzle = glb.named(MUZZLE_NODE)
    follows = glb.parent.get(muzzle) == barrel
    step = np.eye(4)
    step[1, 3] = -RECOIL
    before = glb.model_matrix(muzzle)[:3, 3]
    after = (matrix @ step @ np.linalg.inv(matrix) @ np.append(before, 1.0))[:3] if follows else before
    moved = after - before
    report(f"muzzle anchor follows a {RECOIL} recoil along -barrel axis (moved {np.linalg.norm(moved):.4f})", follows and np.allclose(moved, -RECOIL * axis, atol=0.004))


def check_anchors_clear(glb, report):
    solids = static_solids(glb, set())
    names = [n["name"] for n in glb.nodes if n.get("name", "").startswith("smoke_")]
    for name in names:
        point = glb.model_matrix(glb.named(name))[:3, 3][None, :]
        report(f"{name} outside every mesh volume", inside_solids(point, solids) == 0)


def camera_pixels(points, azimuth):
    a = np.radians(azimuth)
    position = RTS_TARGET + RTS_DISTANCE * np.array([np.sin(a) * np.cos(RTS_ELEVATION), -np.cos(a) * np.cos(RTS_ELEVATION), np.sin(RTS_ELEVATION)])
    forward = (RTS_TARGET - position) / np.linalg.norm(RTS_TARGET - position)
    right = np.cross(forward, [0.0, 0.0, 1.0])
    right /= np.linalg.norm(right)
    up = np.cross(right, forward)
    rel = points - position
    depth = rel @ forward
    scale = np.tan(RTS_FOV / 2)
    width, height = RTS_SIZE
    px = ((rel @ right) / depth / (scale * width / height) + 1) / 2 * width
    py = (1 - (rel @ up) / depth / scale) / 2 * height
    return px, py, depth


def raster_team(triangles, is_team, azimuth):
    """Visible pixels and TEAM pixels of the model from the RTS camera at one azimuth."""
    width, height = RTS_SIZE
    px, py, depth = camera_pixels(triangles.reshape(-1, 3), azimuth)
    px, py, depth = px.reshape(-1, 3), py.reshape(-1, 3), depth.reshape(-1, 3)
    nearest = np.full((height, width), np.inf)
    team = np.zeros((height, width), bool)
    for k in range(len(px)):
        x0, x1 = int(np.floor(px[k].min())), int(np.ceil(px[k].max()))
        y0, y1 = int(np.floor(py[k].min())), int(np.ceil(py[k].max()))
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        det = (px[k, 1] - px[k, 0]) * (py[k, 2] - py[k, 0]) - (px[k, 2] - px[k, 0]) * (py[k, 1] - py[k, 0])
        if abs(det) < 1e-9:
            continue
        u = ((gx - px[k, 0]) * (py[k, 2] - py[k, 0]) - (px[k, 2] - px[k, 0]) * (gy - py[k, 0])) / det
        v = ((px[k, 1] - px[k, 0]) * (gy - py[k, 0]) - (gx - px[k, 0]) * (py[k, 1] - py[k, 0])) / det
        inside = (u >= 0) & (v >= 0) & (u + v <= 1)
        z = depth[k, 0] + u * (depth[k, 1] - depth[k, 0]) + v * (depth[k, 2] - depth[k, 0])
        window = (slice(y0, y1 + 1), slice(x0, x1 + 1))
        closer = inside & (z < nearest[window])
        nearest[window] = np.where(closer, z, nearest[window])
        team[window] = np.where(closer, is_team[k], team[window])
    return int(team.sum()), int(np.isfinite(nearest).sum())


def team_shares(glb):
    corners, flags = [], []
    for index in glb.mesh_nodes():
        prim = glb.doc["meshes"][glb.nodes[index]["mesh"]]["primitives"][0]
        triangles = glb.accessor(prim["indices"]).reshape(-1, 3)
        red = glb.accessor(prim["attributes"]["COLOR_0"])[:, 0][triangles]
        corners.append(world_triangles(glb, index))
        flags.append((red > 0.5).all(axis=1))
    triangles, is_team = np.concatenate(corners), np.concatenate(flags)
    return {az: raster_team(triangles, is_team, az) for az in AZIMUTHS}, area_share(triangles, is_team)


def area_share(triangles, is_team):
    """TEAM share of the surface area of triangles that do not face down (normal z above -0.2)."""
    cross = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    area = np.linalg.norm(cross, axis=1) / 2
    upward = cross[:, 2] / np.maximum(np.linalg.norm(cross, axis=1), 1e-12) > -0.2
    return float(area[upward & is_team].sum() / area[upward].sum())


def print_team_table(paths):
    for path in paths:
        shares, area = team_shares(Glb(path))
        cells = " ".join(f"{az}={100 * t / max(1, solid):.1f}" for az, (t, solid) in shares.items())
        mean = sum(t / max(1, solid) for t, solid in shares.values()) / len(shares)
        print(f"TEAM {path.split('/')[-1]}: az {cells} mean={100 * mean:.1f}% model_px_az0={shares[0][1]} area={100 * area:.1f}%")


def check(path):
    glb = Glb(path)
    results = []

    def report(label, ok):
        results.append(ok)
        print(f"CHECK {'ok  ' if ok else 'FAIL'} {path.split('/')[-1]}: {label}")

    check_asset_rules(glb, report)
    check_envelope(glb, report)
    check_flat_tree(glb, report)
    check_sweep(glb, report)
    check_recoil(glb, report)
    check_anchors_clear(glb, report)
    return all(results)


def main():
    if sys.argv[1] == "--team":
        print_team_table(sys.argv[2:])
        return 0
    outcomes = [check(path) for path in sys.argv[1:]]
    print("CHECK_OK" if all(outcomes) else "CHECK_FAILED")
    return 0 if all(outcomes) else 1


if __name__ == "__main__":
    sys.exit(main())
