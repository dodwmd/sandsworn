"""Compare the images embedded in two GLBs, byte for byte.

python3 tess_harvester_images_same.py <rebuilt.glb> <committed.glb>
Exits 0 and prints IMAGES_SAME when every embedded image (base colour, normal, ORM) of the two files is identical.
"""

import json
import struct
import sys


def embedded_images(path):
    with open(path, "rb") as handle:
        data = handle.read()
    json_length = struct.unpack_from("<I", data, 12)[0]
    document = json.loads(data[20 : 20 + json_length])
    binary_start = 20 + json_length + 8
    views = document["bufferViews"]
    images = []
    for image in document.get("images", []):
        view = views[image["bufferView"]]
        start = binary_start + view.get("byteOffset", 0)
        images.append(data[start : start + view["byteLength"]])
    return images


def main():
    rebuilt, committed = embedded_images(sys.argv[1]), embedded_images(sys.argv[2])
    same = len(rebuilt) == len(committed) and all(a == b for a, b in zip(rebuilt, committed))
    print("IMAGES_SAME" if same else f"IMAGES_DIFFERENT rebuilt {[len(i) for i in rebuilt]} committed {[len(i) for i in committed]}")
    sys.exit(0 if same else 1)


if __name__ == "__main__":
    main()
