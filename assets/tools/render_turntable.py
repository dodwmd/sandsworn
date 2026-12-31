"""Render a contact sheet, RTS-camera views and optional turntable frames.

blender -b --python-exit-code 1 --python render_turntable.py -- <model.blend|model.py> <outdir>
    [--engine eevee|cycles] [--no-figure] [--samples N] [--turntable FRAMES]
"""

import argparse
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scene_kit as kit

PANEL = 400
RTS_CROP = (640, 360)
ANGLES = {
    "front": (180, 12),
    "side": (90, 12),
    "rear": (0, 12),
    "three_quarter": (35, 28),
}


def parse():
    parser = argparse.ArgumentParser()
    parser.add_argument("model")
    parser.add_argument("outdir")
    parser.add_argument("--engine", default="eevee", choices=["eevee", "cycles"])
    parser.add_argument("--no-figure", action="store_true")
    parser.add_argument("--samples", type=int, default=24)
    parser.add_argument("--turntable", type=int, default=0)
    return parser.parse_args(kit.script_args())


def orbit_camera(name, centre, radius, azimuth_deg, elevation_deg, fov=0.45):
    az, el = math.radians(azimuth_deg), math.radians(elevation_deg)
    offset = Vector(
        (math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))
    )
    dist = radius / math.sin(fov / 2) * 1.05
    return kit.add_camera(name, centre + offset * dist, centre, fov=fov)


def framing(lo, hi):
    centre = (lo + hi) / 2
    return centre, (hi - lo).length / 2


def contact_sheet(path, centre, radius, args):
    kit.configure_render(args.engine_id, PANEL, PANEL, args.samples)
    panels = []
    for name, (az, el) in ANGLES.items():
        cam = orbit_camera(f"cam_{name}", centre, radius, az, el)
        tmp = os.path.join(args.outdir, f"_{name}.png")
        kit.render_to(cam, tmp)
        img = bpy.data.images.load(tmp)
        buf = np.empty(PANEL * PANEL * 4, dtype=np.float32)
        img.pixels.foreach_get(buf)
        panels.append(buf.reshape(PANEL, PANEL, 4))
        bpy.data.images.remove(img)
        os.remove(tmp)
    sheet = np.concatenate(
        [np.concatenate(panels[2:], axis=1), np.concatenate(panels[:2], axis=1)], axis=0
    )
    out = bpy.data.images.new("sheet", PANEL * 2, PANEL * 2, alpha=True)
    out.pixels.foreach_set(sheet.ravel())
    out.filepath_raw = path
    out.file_format = "PNG"
    out.save()


def rts_view(path, lo, hi, distance, args):
    """Game camera: 30 degrees above horizontal, vertical fov 0.8 rad, at 1080p pixel density."""
    width, height = RTS_CROP
    crop_fov = 2 * math.atan(math.tan(kit.RTS_FOV / 2) * height / 1080)
    kit.configure_render(args.engine_id, width, height, args.samples)
    target = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, 0))
    pitch = kit.RTS_ELEVATION
    location = target + Vector((0, -math.cos(pitch), math.sin(pitch))) * distance
    cam = kit.add_camera("cam_rts", location, target, fov=crop_fov)
    kit.render_to(cam, path)


def turntable(frames, centre, radius, args):
    kit.configure_render(args.engine_id, 256, 256, args.samples)
    for i in range(frames):
        cam = orbit_camera(f"cam_turn{i}", centre, radius, 360 * i / frames, 22)
        kit.render_to(cam, os.path.join(args.outdir, f"turntable_{i:03d}.png"))


def main():
    args = parse()
    args.engine_id = "CYCLES" if args.engine == "cycles" else "BLENDER_EEVEE"
    args.outdir = os.path.abspath(args.outdir)
    os.makedirs(args.outdir, exist_ok=True)
    kit.clear_scene()
    kit.load_model(args.model)
    lo, hi = kit.setup_kit(figure=not args.no_figure)
    all_lo = Vector((min(lo.x, -0.5), lo.y, 0))
    all_hi = Vector((hi.x + (0.9 if not args.no_figure else 0), hi.y, max(hi.z, 0.1)))
    centre, radius = framing(all_lo, all_hi)
    contact_sheet(os.path.join(args.outdir, "contact_sheet.png"), centre, radius, args)
    rts_view(os.path.join(args.outdir, "rts.png"), all_lo, all_hi, kit.RTS_DISTANCE, args)
    rts_view(os.path.join(args.outdir, "rts_far.png"), all_lo, all_hi, kit.RTS_FAR_DISTANCE, args)
    if args.turntable:
        turntable(args.turntable, centre, radius, args)
    print(f"RENDER_DONE engine={args.engine_id} outdir={args.outdir}")


main()
