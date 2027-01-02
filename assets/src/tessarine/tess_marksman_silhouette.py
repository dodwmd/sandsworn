#!/usr/bin/env python3
"""Silhouette difference of the marksman from the other infantry at the game camera (plain Python with numpy, no Blender).

nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/tess_marksman_silhouette.py public/models/tessarine/units public/models/meridian/units"
The RTS camera (pitch 30 degrees, vertical fov 0.8, 1080p, supersampled 4x) looks at the model from 8 azimuths at 22 and 48 tiles.
Each model is rastered to a filled silhouette anchored at the middle of its soles, and the marksman's silhouette is compared with
that of the Tessarine infantry, the Meridian infantry and the Meridian rampart guard: intersection over union per azimuth and
distance, and the pixels that differ. The rule: the marksman shares at most `IOU_MAX` of its silhouette with each of them at
every azimuth and both distances. Prints SILHOUETTE_PASS or one FAIL line per pair and exits 1.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in (HERE, os.path.join(HERE, "..", "meridian")):
    sys.path.insert(0, folder)
import figure_check as shared
import figure_data as data
import tess_infantry_team as camera

DISTANCES = (22.0, 48.0)
IOU_MAX = 0.85
ANCHOR_ROW = 0.75
OTHERS = (("tessarine/infantry", "tessarine"), ("infantry", "meridian"), ("meridian-rampart-guard", "meridian"))
MARKSMAN = ("tessarine/marksman", "tessarine")


def world_triangles(path, key):
    glb = shared.Glb(path, data.model_for(key))
    return np.concatenate([glb.world_vertices(node)[glb.triangles(node)] for node in glb.parts().values()])


def silhouette(triangles, azimuth, distance):
    """Filled silhouette (window x window bool) with the middle of the soles at a fixed pixel."""
    sole, _ = camera.project(np.zeros((1, 3)), azimuth, distance)
    shift = np.array([camera.WINDOW / 2, camera.WINDOW * ANCHOR_ROW]) - sole[0]
    nearest, unused = np.full((camera.WINDOW, camera.WINDOW), np.inf), np.zeros((camera.WINDOW, camera.WINDOW), bool)
    for tri in triangles:
        screen, depth = camera.project(tri, azimuth, distance)
        camera.fill_triangle(nearest, unused, screen + shift, depth, False)
    return np.isfinite(nearest)


def overlap(first, second):
    """(intersection over union, pixels only in one of the two) in supersampled pixels."""
    both, either = (first & second).sum(), (first | second).sum()
    return float(both / max(1, either)), int(either - both)


def compare(marksman, other, label):
    problems = []
    for distance in DISTANCES:
        ious = []
        for azimuth in camera.AZIMUTHS:
            iou, _ = overlap(silhouette(marksman, azimuth, distance), silhouette(other, azimuth, distance))
            ious.append(iou)
            if iou > IOU_MAX:
                problems.append(f"{label} at {distance:g} tiles, azimuth {azimuth}: silhouette IoU {iou:.3f} over {IOU_MAX}")
        print(f"SILHOUETTE {label} {distance:g} tiles IoU per azimuth " + " ".join(f"{iou:.2f}" for iou in ious) + f" (mean {np.mean(ious):.3f})")
    return problems


def model_path(key, faction, tessarine_dir, meridian_dir):
    model = data.model_for(key)
    return os.path.join(tessarine_dir if faction == "tessarine" else meridian_dir, model["id"] + ".glb")


def main():
    tessarine_dir, meridian_dir = sys.argv[1], sys.argv[2]
    marksman = world_triangles(model_path(*MARKSMAN, tessarine_dir, meridian_dir), MARKSMAN[0])
    problems = []
    for key, faction in OTHERS:
        other = world_triangles(model_path(key, faction, tessarine_dir, meridian_dir), key)
        problems += compare(marksman, other, f"gale-marksman vs {faction}/{data.model_for(key)['id']}")
    for line in problems:
        print("FAIL", line)
    print("SILHOUETTE_PASS" if not problems else f"SILHOUETTE_FAIL {len(problems)}")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
