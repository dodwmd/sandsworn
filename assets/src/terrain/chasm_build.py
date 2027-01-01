"""Write public/models/world/terrain/chasm.glb: the 15 chasm pieces of art bible 1b.5 in one file.

python3 assets/src/terrain/chasm_build.py [output.glb]
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import chasm_glb
import chasm_pieces

DEFAULT_OUTPUT = os.path.join(HERE, "..", "..", "..", "public", "models", "world", "terrain", "chasm.glb")


def main():
    output = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else DEFAULT_OUTPUT)
    os.makedirs(os.path.dirname(output), exist_ok=True)
    pieces = chasm_pieces.all_piece_meshes()
    chasm_glb.write_glb(output, pieces)
    triangles = sum(len(mesh) for _, mesh in pieces)
    print(f"EXPORTED {output} ({os.path.getsize(output)} bytes, {len(pieces)} pieces, {triangles} triangles)")


if __name__ == "__main__":
    main()
