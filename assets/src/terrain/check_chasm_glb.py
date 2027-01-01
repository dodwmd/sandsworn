"""Export gate for public/models/world/terrain/chasm.glb, read back from the file (art bible 1b.5, chapter 20 step 8).

python3 assets/src/terrain/check_chasm_glb.py [chasm.glb]

One material, no embedded images, 17 named nodes (the 15 pieces plus mirrored V7a and V7b), at most 80 triangles each and 1,200 in all, inside one tile, ground at z 0,
the attributes the renderer reads and no others (TEXCOORD_0 is the wall coordinate), the README states the crack floor formula of chasm_crack_floor, and the file equals a clean rebuild from the sources byte for byte.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import chasm_crack_floor
import chasm_gate
import chasm_glb
import chasm_pieces

DEFAULT_PATH = os.path.join(HERE, "..", "..", "..", "public", "models", "world", "terrain", "chasm.glb")
ATTRIBUTES = {"POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"}
README = os.path.join(HERE, "README.md")
TOTAL_LIMIT = 1200
PIECE_LIMIT = 80


def structure_failures(document):
    failures = []
    if len(document.get("materials", [])) != 1:
        failures.append("not exactly one material")
    if document.get("images") or document.get("textures"):
        failures.append("embedded textures: the three maps are shared files")
    if sorted(node["name"] for node in document["nodes"]) != sorted(chasm_pieces.node_names()):
        failures.append("node names differ from the 15 pieces of 1b.5 plus the two mirrored nodes")
    if set(document["meshes"][0]["primitives"][0]["attributes"]) != ATTRIBUTES:
        failures.append("attributes differ from the renderer contract: every attribute must be one the renderer reads")
    with open(README, encoding="utf-8") as handle:
        if chasm_crack_floor.FORMULA not in handle.read():
            failures.append("the README does not state the crack floor formula of chasm_crack_floor")
    return failures


def mesh_failures(name, mesh):
    failures = []
    count = len(mesh["indices"]) // 3
    if count > PIECE_LIMIT:
        failures.append(f"{name}: {count} triangles")
    heights = [v[1] for v in mesh["POSITION"]]
    if max(abs(v[0]) for v in mesh["POSITION"]) > 0.5 + 1e-6 or max(abs(v[2]) for v in mesh["POSITION"]) > 0.5 + 1e-6:
        failures.append(f"{name}: outside one tile")
    has_ground = any(abs(h) < 1e-9 for h in heights) or name == "valley_interior"
    if max(heights) > 0.03 + 1e-6 or min(heights) < -0.8 - 1e-6 or not has_ground:
        failures.append(f"{name}: heights {min(heights):.3f} to {max(heights):.3f}, ground is not at z 0")
    if any(not 0.0 <= value <= 1.0 for color in mesh["COLOR_0"] for value in color):
        failures.append(f"{name}: vertex colour outside 0..1")
    return failures


def winding_normal(a, b, c):
    """Normal of a counter-clockwise triangle in glTF axes."""
    ux, uy, uz = (b[i] - a[i] for i in range(3))
    vx, vy, vz = (c[i] - a[i] for i in range(3))
    return uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx


def normal_failures(name, mesh):
    bad = 0
    for start in range(0, len(mesh["indices"]), 3):
        corners = [mesh["indices"][start + k] for k in range(3)]
        cross = winding_normal(*(mesh["POSITION"][i] for i in corners))
        length = sum(c * c for c in cross) ** 0.5
        stored = mesh["NORMAL"][corners[0]]
        if length == 0.0 or sum(c * n for c, n in zip(cross, stored, strict=True)) / length < 0.999:
            bad += 1
    return [f"{name}: {bad} normals disagree with the winding"] if bad else []


def facing_failures(name, mesh):
    return chasm_gate.wall_failures(name, chasm_glb.mesh_to_triangles(mesh)) + normal_failures(name, mesh)


def reversed_walls(mesh):
    """A copy of a mesh with every vertical face wound the other way, with its normal left as it was."""
    result = dict(mesh, indices=list(mesh["indices"]))
    triangles = chasm_glb.mesh_to_triangles(mesh)
    for n, triangle in enumerate(triangles):
        if chasm_gate.is_wall(triangle):
            first = 3 * n
            result["indices"][first + 1], result["indices"][first + 2] = mesh["indices"][first + 2], mesh["indices"][first + 1]
    return result


def has_walls(mesh):
    return any(chasm_gate.is_wall(t) for t in chasm_glb.mesh_to_triangles(mesh))


def selftest(meshes):
    blind = [name for name, mesh in meshes.items() if has_walls(mesh) and not facing_failures(name, reversed_walls(mesh))]
    print("GLB selftest: reversed walls " + ("MISSED in " + ", ".join(blind) if blind else "caught in every node with walls"))
    return [f"{name}: reversed walls not caught" for name in blind]


def check(path):
    document, meshes = chasm_glb.read_glb(path)
    failures = structure_failures(document)
    total = sum(len(mesh["indices"]) // 3 for mesh in meshes.values())
    for name, mesh in meshes.items():
        failures += mesh_failures(name, mesh) + facing_failures(name, mesh)
    failures += selftest(meshes)
    if total > TOTAL_LIMIT:
        failures.append(f"{total} triangles in all, limit {TOTAL_LIMIT}")
    with open(path, "rb") as handle:
        committed = handle.read()
    if committed != chasm_glb.encode_glb(chasm_pieces.all_piece_meshes()):
        failures.append("file differs from a clean rebuild")
    print(f"GLB {len(meshes)} nodes, {total} triangles, {len(committed)} bytes")
    return failures


if __name__ == "__main__":
    problems = check(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else DEFAULT_PATH))
    print("GLB " + ("FAIL: " + "; ".join(problems) if problems else "OK"))
    raise SystemExit(1 if problems else 0)
