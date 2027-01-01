"""Write and read the chasm piece GLB (glTF 2.0 binary) without Blender, so the file is byte-for-byte reproducible.

Axes follow assets/README.md (glTF Y up): game (x, y, z) with z up is stored as (x, z, -y); one unit is one tile.
Vertex attributes: POSITION, NORMAL (flat), TEXCOORD_0 (the wall texture; ground, floor and depth have no attribute, the shader samples the world position) and
COLOR_0 = (wall or lip 1, baked ambient occlusion, ground face 1). The single material carries no embedded textures; its
extras name the shared maps under public/textures/terrain so the nodes and the three maps are counted once (5.5).
"""

import json
import math
import struct

import chasm_crack_floor
import chasm_shape

MAPS = {
    "floor": "textures/terrain/chasm-floor.png",
    "wall": "textures/terrain/chasm-wall.png",
    "depth": "textures/terrain/chasm-depth.png",
    "normal": "textures/terrain/pit-normal.png",
}
MATERIAL_EXTRAS = {
    "maps": MAPS,
    "texcoord0": "wall texture: u once per tile along the run, v from the lip so strata line up across pieces; the only coordinate in the file",
    "groundFloorDepthSampling": "no attribute: sample ground, floor and depth at the world position, u = x / 4, v = y / 4 (x east, y north = -glTF z, v up), wrapped",
    "groundKind": "ground faces take the splat of the neighbour families (art bible 3.6, which also covers the deferred sand drift); the review renders use the nearest non-chasm neighbour's kind as a placeholder",
    "color0": "r 1 on wall and lip, g baked ambient occlusion, b 1 on ground faces",
    "crackFloorFactor": chasm_crack_floor.FACTOR,
    "crackFloor": "floor deeper than 0.65 tile: " + chasm_crack_floor.FORMULA + " (a value clamp that keeps the hue)",
    "valleyFloor": "the floor map unchanged, depth.r does not apply",
    "valueFloorLinear": chasm_crack_floor.VALUE_FLOOR_LINEAR,
    "depthChannels": "r shades the crack floor; g crack width and b rim wear are spare, no shader reads them; a is 255",
    "placement": "rotation: quarter turns counter-clockwise from above, +angle about glTF +Y, about the node origin; no mirror, no scale: the mirrored pieces are their own nodes",
}
JSON_CHUNK, BIN_CHUNK = 0x4E4F534A, 0x004E4942
FLOAT, UNSIGNED_SHORT = 5126, 5123
ARRAY_BUFFER, ELEMENT_ARRAY_BUFFER = 34962, 34963
MAGIC = 0x46546C67


def flat_normal(a, b, c):
    ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
    vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
    nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
    length = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
    return nx / length, ny / length, nz / length


def to_gltf(x, y, z):
    return x, z, -y


def attribute_arrays(triangles):
    arrays = {name: [] for name in ("POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0")}
    for triangle in triangles:
        normal = to_gltf(*flat_normal(*triangle))
        for v in triangle:
            arrays["POSITION"].append(to_gltf(v[0], v[1], v[2]))
            arrays["NORMAL"].append(normal)
            arrays["TEXCOORD_0"].append((v[5], 1.0 - v[6]))
            arrays["COLOR_0"].append((v[7], v[8], v[9]))
    return arrays


def pack_floats(values):
    return b"".join(struct.pack(f"<{len(item)}f", *item) for item in values)


class Builder:
    def __init__(self):
        self.blob = bytearray()
        self.views, self.accessors = [], []

    def add(self, data, target, component, count, kind, bounds=None):
        while len(self.blob) % 4:
            self.blob.append(0)
        self.views.append({"buffer": 0, "byteOffset": len(self.blob), "byteLength": len(data), "target": target})
        self.blob += data
        accessor = {"bufferView": len(self.views) - 1, "componentType": component, "count": count, "type": kind}
        if bounds:
            accessor["min"], accessor["max"] = bounds
        self.accessors.append(accessor)
        return len(self.accessors) - 1


def add_mesh(builder, triangles):
    arrays = attribute_arrays(triangles)
    count = len(arrays["POSITION"])
    kinds = {"POSITION": "VEC3", "NORMAL": "VEC3", "TEXCOORD_0": "VEC2", "COLOR_0": "VEC3"}
    attributes = {}
    for name, values in arrays.items():
        bounds = None
        if name == "POSITION":
            bounds = ([min(v[i] for v in values) for i in range(3)], [max(v[i] for v in values) for i in range(3)])
        attributes[name] = builder.add(pack_floats(values), ARRAY_BUFFER, FLOAT, count, kinds[name], bounds)
    indices = builder.add(struct.pack(f"<{count}H", *range(count)), ELEMENT_ARRAY_BUFFER, UNSIGNED_SHORT, count, "SCALAR")
    return {"primitives": [{"attributes": attributes, "indices": indices, "material": 0, "mode": 4}]}


def build_document(pieces):
    builder = Builder()
    meshes, nodes = [], []
    for index, (name, triangles) in enumerate(pieces):
        mesh = add_mesh(builder, triangles)
        mesh["name"] = name
        meshes.append(mesh)
        nodes.append({"name": name, "mesh": index, "extras": {"triangles": len(triangles)}})
    material = {
        "name": "chasm",
        "pbrMetallicRoughness": {"baseColorFactor": [0.32, 0.29, 0.26, 1.0], "metallicFactor": 0.0, "roughnessFactor": 1.0},
        "extras": MATERIAL_EXTRAS,
    }
    document = {
        "asset": {"version": "2.0", "generator": "assets/src/terrain/chasm_glb.py"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": [material],
        "accessors": builder.accessors,
        "bufferViews": builder.views,
        "buffers": [{"byteLength": len(builder.blob)}],
    }
    return document, bytes(builder.blob)


def padded(data, fill):
    return data + fill * (-len(data) % 4)


def encode_glb(pieces):
    document, blob = build_document(pieces)
    text = padded(json.dumps(document, sort_keys=True, separators=(",", ":")).encode(), b" ")
    blob = padded(blob, b"\0")
    total = 12 + 8 + len(text) + 8 + len(blob)
    header = struct.pack("<III", MAGIC, 2, total)
    return header + struct.pack("<II", len(text), JSON_CHUNK) + text + struct.pack("<II", len(blob), BIN_CHUNK) + blob


def write_glb(path, pieces):
    with open(path, "wb") as handle:
        handle.write(encode_glb(pieces))


def read_glb(path):
    """Return (json document, {node name: {attribute: [tuples]}}) read back from a GLB."""
    with open(path, "rb") as handle:
        data = handle.read()
    magic, version, total = struct.unpack_from("<III", data, 0)
    if magic != MAGIC or version != 2 or total != len(data):
        raise ValueError(f"{path}: not a glTF 2.0 binary")
    length, kind = struct.unpack_from("<II", data, 12)
    document = json.loads(data[20 : 20 + length])
    blob_length = struct.unpack_from("<I", data, 20 + length)[0]
    blob = data[28 + length : 28 + length + blob_length]
    return document, {node["name"]: read_mesh(document, blob, node["mesh"]) for node in document["nodes"]}


def read_accessor(document, blob, index):
    accessor = document["accessors"][index]
    view = document["bufferViews"][accessor["bufferView"]]
    width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[accessor["type"]]
    fmt = "<" + ("H" if accessor["componentType"] == UNSIGNED_SHORT else "f") * width
    stride = struct.calcsize(fmt)
    return [struct.unpack_from(fmt, blob, view["byteOffset"] + i * stride) for i in range(accessor["count"])]


def read_mesh(document, blob, mesh_index):
    primitive = document["meshes"][mesh_index]["primitives"][0]
    result = {name: read_accessor(document, blob, index) for name, index in primitive["attributes"].items()}
    result["indices"] = [value[0] for value in read_accessor(document, blob, primitive["indices"])]
    return result


def mesh_to_triangles(mesh):
    """Triangles in the 10-field vertex layout of chasm_shape, in game axes, from a mesh read back by read_glb; the file has no ground coordinate, so u0 v0 are the authored frame."""
    vertices = []
    for index in range(len(mesh["POSITION"])):
        gx, gy, gz = mesh["POSITION"][index]
        u1, v1 = mesh["TEXCOORD_0"][index]
        u0, v0 = chasm_shape.authored_ground_uv(gx, -gz)
        kind, ao, ground = mesh["COLOR_0"][index]
        vertices.append((gx, -gz, gy, u0, v0, u1, 1.0 - v1, kind, ao, ground))
    return [tuple(vertices[i] for i in mesh["indices"][n : n + 3]) for n in range(0, len(mesh["indices"]), 3)]
