"""Cycles preview renders of the sandwyrm (CPU, denoised, warm low sun, sand ground).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python sandwyrm_render.py -- <outdir> [samples] [only=name,name]
only picks from hero, contact, rts, pose, hp, wear (default all). Outputs in <outdir>:
  hero_3q, hero_rear, contact_sheet, rts (roam pose), rts_far, rts_zoom, rts_rot135, pose_<name>, pose_sheet,
  hp_reference, wear_<state>, rts_<state>, wear_sheet.
The five committed renders are hero_3q, contact_sheet, wear_sheet, pose_sheet and rts. There is no TEAM zone and no seat tint.
The hero, contact and wear renders show the surfaced arch inside the devour crater (heap out, jaws closed); the rts renders
and the pose sheet show the travelling poses. Sand spray in the pose sheet is a preview of the effect at the anchors.
"""

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = os.path.abspath(args[0]) if args else "/tmp/sandwyrm_renders"
SAMPLES = int(args[1]) if len(args) > 1 else 96
ONLY = set(args[2].split("=")[1].split(",")) if len(args) > 2 and args[2].startswith("only=") else None
os.makedirs(OUT, exist_ok=True)

import sandwyrm_geo as geo
import sandwyrm_paint as paint
import sandwyrm_poses as poses
from harvester_geo import hsh

MAPS = os.path.join(HERE, "sandwyrm_maps")
RTS_ELEV = math.radians(30)
RTS_FOV = 0.8
TILE_M = 5.0
STATES = {100: "wear100", 60: "wear60", 25: "wear25", 0: "carcass"}
HERO_SIZE = (1200, 750)
CONTACT_TILE = 450
POSE_TILE = (560, 420)
WEAR_TILE = 450
PREVIEW_POSES = (("idle", 100), ("roam", 100), ("hunt", 100), ("devour", 100), ("retreat", 25), ("submerged", 100))
RTS_POSE = "roam"


def setup_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = TILE_M
    scene.render.engine = "CYCLES"
    cyc = scene.cycles
    cyc.device = "CPU"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 6
    cyc.samples = SAMPLES
    cyc.use_denoising = True
    cyc.seed = 3
    cyc.use_animated_seed = False
    cyc.max_bounces = 6
    scene.view_settings.view_transform = "AgX"
    looks = [i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties["look"].enum_items]
    scene.view_settings.look = "AgX - Punchy" if "AgX - Punchy" in looks else "None"
    scene.view_settings.exposure = -0.5
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.compression = 100
    add_world(scene)
    add_suns(scene)
    ground()


def add_world(scene):
    world = bpy.data.worlds.new("preview_sky")
    world.use_nodes = True
    nodes = world.node_tree.nodes
    nodes.clear()
    sky = nodes.new("ShaderNodeTexSky")
    sky.sky_type = "MULTIPLE_SCATTERING"
    sky.sun_disc = False
    sky.sun_elevation = math.radians(22)
    sky.sun_rotation = math.radians(210)
    sky.air_density = 1.0
    sky.aerosol_density = 2.2
    bg = nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 0.34
    out = nodes.new("ShaderNodeOutputWorld")
    warm = nodes.new("ShaderNodeMix")
    warm.data_type = "RGBA"
    warm.inputs[0].default_value = 0.55
    warm.inputs[7].default_value = (0.62, 0.50, 0.38, 1.0)
    world.node_tree.links.new(sky.outputs["Color"], warm.inputs[6])
    world.node_tree.links.new(warm.outputs[2], bg.inputs["Color"])
    world.node_tree.links.new(bg.outputs["Background"], out.inputs["Surface"])
    scene.world = world


def add_suns(scene):
    for name, energy, colour, tilt, turn in (("key_sun", 4.4, (1.0, 0.78, 0.52), 23, -34), ("fill_sun", 0.5, (1.0, 0.93, 0.84), 50, 140)):
        light = bpy.data.lights.new(name, "SUN")
        light.energy, light.color = energy, colour
        light.angle = math.radians(1.2)
        obj = bpy.data.objects.new(name, light)
        obj.rotation_euler = (math.radians(90 - tilt), 0, math.radians(turn))
        scene.collection.objects.link(obj)


def ground():
    mesh = bpy.data.meshes.new("ground")
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=2, y_segments=2, size=120.0)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("ground", mesh)
    bpy.context.scene.collection.objects.link(obj)
    mat = bpy.data.materials.new("sand")
    mat.use_nodes = True
    t = mat.node_tree
    bsdf = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    coord = t.nodes.new("ShaderNodeTexCoord")
    nz = t.nodes.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = 3.0
    nz.inputs["Detail"].default_value = 6.0
    wave = t.nodes.new("ShaderNodeTexWave")
    wave.inputs["Scale"].default_value = 5.5
    wave.inputs["Distortion"].default_value = 6.0
    ramp = t.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*paint.lin("C9A66C"), 1)
    ramp.color_ramp.elements[1].color = (*paint.lin("DFBF80"), 1)
    bump = t.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.4
    bump.inputs["Distance"].default_value = 0.02
    t.links.new(coord.outputs["Object"], nz.inputs["Vector"])
    t.links.new(coord.outputs["Object"], wave.inputs["Vector"])
    t.links.new(nz.outputs["Fac"], ramp.inputs["Fac"])
    t.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    t.links.new(wave.outputs["Fac"], bump.inputs["Height"])
    t.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.95
    mesh.materials.append(mat)


def preview_material(maps_prefix):
    mat = bpy.data.materials.new(f"sandwyrm_preview_{maps_prefix}")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    n, link = t.nodes.new, t.links.new
    out, bsdf = n("ShaderNodeOutputMaterial"), n("ShaderNodeBsdfPrincipled")
    link(bsdf.outputs["BSDF"], out.inputs["Surface"])

    def tex(name, colour):
        node = n("ShaderNodeTexImage")
        img = bpy.data.images.load(os.path.join(MAPS, f"{maps_prefix}_{name}.png"), check_existing=True)
        img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
        node.image = img
        node.interpolation = "Linear"
        return node

    base, nrm, orm = tex("base", True), tex("normal", False), tex("orm", False)
    nmap, sep = n("ShaderNodeNormalMap"), n("ShaderNodeSeparateColor")
    link(nrm.outputs["Color"], nmap.inputs["Color"])
    link(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    link(orm.outputs["Color"], sep.inputs["Color"])
    link(sep.outputs["Green"], bsdf.inputs["Roughness"])
    link(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    link(base.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def load_model(wear):
    ns = {"__file__": os.path.join(HERE, "sandwyrm.py"), "WEAR": wear, "BUILD": False}
    exec(open(ns["__file__"]).read(), ns)
    objs = ns["build"](wear)
    mat = preview_material(f"wear{wear}")
    for o in objs:
        o.data.materials.clear()
        o.data.materials.append(mat)
    for o in bpy.data.objects:
        if o.name.startswith(("sandwyrm_", "anchor_")):
            o["rest_location"] = tuple(o.location)
            o["rest_rotation"] = tuple(o.rotation_euler)
    return objs


def clear_model():
    for o in list(bpy.data.objects):
        if o.name.startswith(("sandwyrm_", "anchor_", "hp_", "spray")):
            bpy.data.objects.remove(o, do_unlink=True)


def node(name):
    return bpy.data.objects.get(f"sandwyrm_{name}")


def rest(obj):
    obj.location = Vector(obj["rest_location"])
    obj.rotation_euler = tuple(obj["rest_rotation"])
    obj.scale = (1.0, 1.0, 1.0)


def rotate_x(obj, degrees):
    if obj is not None:
        obj.rotation_euler.x = obj["rest_rotation"][0] + math.radians(degrees)


def lift_front_plates(values):
    for index in poses.FRONT_LIFT_PLATES:
        plate = node(geo.plate_name(index))
        if plate is not None:
            plate.location = Vector(plate["rest_location"]) + Vector((0, 0, values["front_lift"]))


def open_jaws(values):
    for side, tag in ((1, "L"), (-1, "R")):
        jaw = node(f"mandible_{tag}")
        if jaw is not None:
            jaw.rotation_euler.z = jaw["rest_rotation"][2] + math.radians(side * values["jaw"])
    rotate_x(node("scoop"), -values["scoop"])


def spread_heap(values):
    heap = node("heap")
    heap.scale = (values["heap_x"], values["heap_y"], values["heap_z"])
    heap.location = Vector(heap["rest_location"]) + Vector((0, values["heap_dy"], 0))


def apply_pose(values):
    """The pose's node transforms on the damage rest pose: sink the trunk, lift the front plates, open the jaws, spread the heap."""
    for o in bpy.data.objects:
        if o.name.startswith("sandwyrm_"):
            rest(o)
    trunk = node("trunk")
    trunk.location = Vector(trunk["rest_location"]) - Vector((0, 0, values["sink"]))
    lift_front_plates(values)
    open_jaws(values)
    spread_heap(values)
    bpy.context.view_layer.update()


def add_spray(values):
    """A fan of sand grains from the spray anchors, a preview of the effect (the game draws its own particles)."""
    for o in list(bpy.data.objects):
        if o.name.startswith("spray"):
            bpy.data.objects.remove(o, do_unlink=True)
    mat = bpy.data.materials.new("spray_sand")
    mat.use_nodes = True
    next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (*paint.lin("D7BC8A"), 1)
    lift = values["sink"] < 0.3
    for tag, count in (("head", 26), ("L", 10), ("R", 10)) if lift else ():
        anchor = bpy.data.objects[f"anchor_spray_{tag}"].matrix_world.translation
        for k in range(count):
            r = 0.05 + 0.1 * hsh(k, ord(tag[0]), 1.0)
            angle = 6.283 * hsh(k, ord(tag[0]), 2.0)
            height = 0.04 + 0.28 * hsh(k, ord(tag[0]), 3.0)
            grain = bpy.data.objects.new(f"spray_{tag}_{k}", bpy.data.meshes.new("grain"))
            bm = bmesh.new()
            bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.012 + 0.012 * hsh(k, 7, 4.0))
            bm.to_mesh(grain.data)
            bm.free()
            grain.data.materials.append(mat)
            grain.location = anchor + Vector((math.cos(angle) * r, math.sin(angle) * r, height))
            bpy.context.scene.collection.objects.link(grain)


def camera(name, location, target, fov):
    data = bpy.data.cameras.new(name)
    data.sensor_fit = "VERTICAL"
    data.angle_y = fov
    data.clip_end = 400
    obj = bpy.data.objects.new(name, data)
    obj.location = location
    obj.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(obj)
    return obj


def render(cam, path, w, h, samples=None):
    scene = bpy.context.scene
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples or SAMPLES
    scene.render.filepath = os.path.join(OUT, path)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)
    print("RENDERED", path)


def orbit(az, el, dist, target=(0, 0.0, 0.3), fov=0.5):
    a, e = math.radians(az), math.radians(el)
    off = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist
    return camera("cam", Vector(target) + off, target, fov)


def rts(path, distance, az=0.0, w=480, h=300):
    crop_fov = 2 * math.atan(math.tan(RTS_FOV / 2) * h / 1080)
    a = math.radians(az)
    off = Vector((math.sin(a) * math.cos(RTS_ELEV), -math.cos(a) * math.cos(RTS_ELEV), math.sin(RTS_ELEV))) * distance
    render(camera("cam", off, (0, 0.1, 0), crop_fov), path, w, h, max(48, SAMPLES // 2))


def tile_images(paths, cols, out):
    imgs = []
    for p in paths:
        im = bpy.data.images.load(os.path.join(OUT, p))
        w, h = im.size
        buf = np.empty(w * h * 4, np.float32)
        im.pixels.foreach_get(buf)
        imgs.append(buf.reshape(h, w, 4))
        bpy.data.images.remove(im)
    rows = [np.concatenate(imgs[i : i + cols], axis=1) for i in range(0, len(imgs), cols)]
    sheet = np.concatenate(rows[::-1], axis=0)
    img = bpy.data.images.new("sheet", sheet.shape[1], sheet.shape[0], alpha=True)
    img.pixels.foreach_set(sheet.ravel())
    img.filepath_raw = os.path.join(OUT, out)
    img.file_format = "PNG"
    img.save()


def want(name):
    return ONLY is None or name in ONLY or (name == "wear" and any(o.startswith("wear") for o in ONLY))


def render_hero():
    render(orbit(150, 24, 5.6), "hero_3q.png", *HERO_SIZE, SAMPLES * 2)
    render(orbit(-35, 24, 5.6), "hero_rear.png", *HERO_SIZE, SAMPLES * 2)


def render_contact():
    names = []
    for tag, (az, el) in {"front": (180, 12), "side": (90, 12), "rear": (0, 12), "three_quarter": (145, 28)}.items():
        render(orbit(az, el, 5.6, fov=0.5), f"_c_{tag}.png", CONTACT_TILE, CONTACT_TILE)
        names.append(f"_c_{tag}.png")
    tile_images([names[2], names[3], names[0], names[1]], 2, "contact_sheet.png")
    for name in names:
        os.remove(os.path.join(OUT, name))


def render_rts():
    apply_pose(poses.POSES[RTS_POSE])
    rts("rts.png", 22.0)
    rts("rts_far.png", 48.0)
    rts("rts_zoom.png", 9.0, 0.0, 640, 400)
    rts("rts_rot135.png", 22.0, 135)
    apply_pose(poses.SURFACED)


def render_poses():
    names, loaded = [], None
    for name, wear in PREVIEW_POSES:
        if wear != loaded:
            clear_model()
            load_model(wear)
            loaded = wear
        apply_pose(poses.POSES[name])
        add_spray(poses.POSES[name])
        render(orbit(150, 26, 5.2, target=(0, 0.1, 0.25)), f"pose_{name}.png", *POSE_TILE)
        names.append(f"pose_{name}.png")
    tile_images(names, 3, "pose_sheet.png")


def render_hp_reference():
    material = paint.build_material(100, shaded=True)
    parts, _ = geo.build(True, 100)
    for part in parts:
        mesh = bpy.data.meshes.new(f"hp_{part.name}")
        part.bm.to_mesh(mesh)
        obj = bpy.data.objects.new(f"hp_{part.name}", mesh)
        mesh.materials.append(material)
        bpy.context.scene.collection.objects.link(obj)
    render(orbit(150, 24, 5.6), "hp_reference.png", *HERO_SIZE, SAMPLES * 2)
    clear_model()


def render_wear_state(tag):
    apply_pose(poses.SURFACED)
    rts(f"rts_{tag}.png", 22.0)
    rts(f"rts_zoom_{tag}.png", 9.0, 0.0, 640, 400)
    render(orbit(150, 26, 5.6, target=(0, 0.0, 0.3)), f"wear_{tag}.png", WEAR_TILE, WEAR_TILE)


def render_hero_group():
    load_model(100)
    apply_pose(poses.SURFACED)
    for name, step in (("hero", render_hero), ("contact", render_contact), ("rts", render_rts)):
        if want(name):
            step()
    clear_model()
    if want("pose"):
        render_poses()
        clear_model()


def render_wear_states():
    sheet = []
    for wear, tag in STATES.items():
        if ONLY is not None and not {"wear", f"wear{wear}"} & ONLY:
            continue
        load_model(wear)
        render_wear_state(tag)
        sheet.append(f"wear_{tag}.png")
        clear_model()
    if len(sheet) == len(STATES):
        tile_images(sheet, 2, "wear_sheet.png")


def main():
    setup_scene()
    if any(want(name) for name in ("hero", "contact", "rts", "pose")):
        render_hero_group()
    if want("hp"):
        render_hp_reference()
    if want("wear"):
        render_wear_states()
    print("RENDER_DONE")


if __name__ == "__main__":
    main()
