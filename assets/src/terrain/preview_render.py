"""Curated preview sheets of the composed terrain set (issue 425).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/preview_render.py -- <render dir> [samples] [percent]

Writes preview_overview.png (RTS camera, 40 px per tile (the game zooms 27 to 58), with the boulder destruction beats as a strip under it),
preview_azimuths.png (2 by 2, azimuths 0, 90, 180 and 270), preview_rts_far.png (27 px per tile), preview_rts_12px.png (12 px per tile, the crack as a depression) and preview_materials.png
(every ground material side by side with hex swatches). The level is preview_level.py. percent scales every resolution
(the determinism check renders small); the committed sheets use 100.
"""

import os
import sys
import tempfile
from typing import NamedTuple

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import chasm_render
import pngio
import preview_glint
import preview_level as level
import preview_markers
import preview_scene as scene_kit
import preview_sheet

OVERVIEW = (1600, 900)
PANEL = (960, 540)
FAR = (1280, 720)
FARTHEST = (640, 360)
BEAT_PANEL = 200
AZIMUTHS = (0, 90, 180, 270)
AZIMUTH_PX_PER_TILE = 38.0
BEAT_PX_PER_TILE = 80.0
BEAT_TIMES = (0.0, 0.3, 0.5, 1.0, 1.8)


def sized(size, percent):
    return tuple(value * percent // 100 for value in size)


class Shot(NamedTuple):
    name: str
    azimuth: int
    px_per_tile: float
    size: tuple
    centre: tuple = scene_kit.PATCH_CENTRE


def shoot(scene, work, shot, percent):
    """Render one shot; percent shrinks the frame and the tile size together, so the framing stays."""
    size = sized(shot.size, percent)
    scene.render.resolution_x, scene.render.resolution_y = size
    scene_kit.remove_camera(scene)
    scene_kit.frame_camera(scene, shot.centre, shot.azimuth, shot.px_per_tile * percent / 100, size[1])
    path = os.path.join(work, f"{shot.name}.png")
    chasm_render.render_to(scene, path)
    return chasm_render.read_render(path)


def beat_frames(scene, work, demo, percent):
    """Intact, cracked, the destruction clip at its beats, and the flat rock tile it leaves."""
    centre = (demo.tile[0] + 0.5, demo.tile[1] + 0.5)
    shots = [("intact", None), ("cracked", None), *(("chunks", time) for time in BEAT_TIMES), (None, None)]
    frames = []
    for index, (which, time) in enumerate(shots):
        demo.show(which)
        if time is not None:
            demo.pose(time)
        frames.append(shoot(scene, work, Shot(f"beat_{index}", 0, BEAT_PX_PER_TILE, (BEAT_PANEL, BEAT_PANEL), centre), percent))
    demo.show(None)
    return frames


def write_overview(scene, work, demo, outdir, percent):
    overview = shoot(scene, work, Shot("overview", 0, scene_kit.OVERVIEW_PX_PER_TILE, OVERVIEW), percent)
    strip = np.concatenate(beat_frames(scene, work, demo, percent), axis=1)
    markers = preview_markers.marker_strip(overview.shape[1], percent)
    pngio.write_png(os.path.join(outdir, "preview_overview.png"), np.concatenate([overview, strip, markers], axis=0))


def write_azimuths(scene, work, outdir, percent):
    frames = [shoot(scene, work, Shot(f"azimuth_{azimuth}", azimuth, AZIMUTH_PX_PER_TILE, PANEL), percent) for azimuth in AZIMUTHS]
    pngio.write_png(os.path.join(outdir, "preview_azimuths.png"), chasm_render.grid_of(frames))


def write_far(scene, work, outdir, percent):
    frame = shoot(scene, work, Shot("far", 0, scene_kit.FAR_PX_PER_TILE, FAR), percent)
    pngio.write_png(os.path.join(outdir, "preview_rts_far.png"), frame)


def write_farthest(scene, work, outdir, percent):
    frame = shoot(scene, work, Shot("farthest", 0, scene_kit.FARTHEST_PX_PER_TILE, FARTHEST), percent)
    pngio.write_png(os.path.join(outdir, "preview_rts_12px.png"), frame)


def build_level_sheets(outdir, work, samples, percent):
    cells = level.level_cells()
    glint_path = scene_kit.write_glint_image(preview_glint.compose_field(preview_glint.load_glint_set()), os.path.join(work, "glint-field.png"))
    scene = scene_kit.build_level(samples, glint_path, cells)
    demo = scene_kit.DestructionDemo()
    write_overview(scene, work, demo, outdir, percent)
    write_azimuths(scene, work, outdir, percent)
    write_far(scene, work, outdir, percent)
    write_farthest(scene, work, outdir, percent)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    outdir = os.path.abspath(args[0])
    samples = int(args[1]) if len(args) > 1 else 32
    percent = int(args[2]) if len(args) > 2 else 100
    os.makedirs(outdir, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="preview-render-") as work:
        build_level_sheets(outdir, work, samples, percent)
        preview_sheet.write_materials_sheet(outdir, work, samples, percent)
    print("RENDERED", outdir)


if __name__ == "__main__":
    main()
