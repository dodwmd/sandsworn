"""Cycles preview renders of an infantry model (CPU, denoised, warm low sun, sand ground, seat tint via TEAM mask).

blender -b --factory-startup --python-exit-code 1 --python figure_render.py -- <model key> <outdir> [samples] [only=name,name]
only picks from hero, contact, rts, pose, team, wear (default all). Curated outputs in <outdir>:
  hero_3q, contact_sheet, wear_sheet, pose_sheet (walk frames 0-7, rest, fired), rts (22, 48 and 6.5 tiles).
The TEAM share (pixels at the RTS camera, rear view and the mean of 8 azimuths per wear state) and the TEAM surface
area share (chapter 00 section 2.3) are printed as TEAM_SHARE and TEAM_AREA lines.
The seat tint exists only in this preview material; the exported GLB keeps the neutral grey TEAM zone.
"""

import importlib
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
MODEL = args[0]
OUT = os.path.abspath(args[1])
SAMPLES = int(args[2]) if len(args) > 2 else 96
ONLY = set(args[3].split("=")[1].split(",")) if len(args) > 3 and args[3].startswith("only=") else None
os.makedirs(OUT, exist_ok=True)

import figure_clip as clip
import figure_data as data

SPEC = data.model_for(MODEL)
paint = importlib.import_module(SPEC["paint"])
PREFIX = SPEC["prefix"]
SEAT = "3F9BFF"
RTS_ELEV = math.radians(30)
RTS_FOV = 0.8
TILE_M = 2.0
TARGET = (0, 0, 0.45)
ENTRY = {"__file__": os.path.join(data.SOURCE_ROOT, SPEC["entry"]), "BUILD": False}
exec(open(ENTRY["__file__"]).read(), ENTRY)
MAPS = ENTRY["MAPS"]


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
    scene.view_settings.look = "AgX - Punchy" if "AgX - Punchy" in [i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties["look"].enum_items] else "None"
    scene.view_settings.exposure = -0.6
    scene.render.image_settings.file_format = "PNG"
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
    sun = bpy.data.lights.new("key_sun", "SUN")
    sun.energy = 4.4
    sun.color = (1.0, 0.78, 0.52)
    sun.angle = math.radians(1.2)
    obj = bpy.data.objects.new("key_sun", sun)
    obj.rotation_euler = (math.radians(90 - 23), 0, math.radians(-34))
    scene.collection.objects.link(obj)
    fill = bpy.data.lights.new("fill_sun", "SUN")
    fill.energy = 0.5
    fill.color = (1.0, 0.93, 0.84)
    fobj = bpy.data.objects.new("fill_sun", fill)
    fobj.rotation_euler = (math.radians(90 - 50), 0, math.radians(140))
    scene.collection.objects.link(fobj)
    ground()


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
    grain = t.nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value = 700.0
    grain.inputs["Detail"].default_value = 2.0
    wave = t.nodes.new("ShaderNodeTexWave")
    wave.inputs["Scale"].default_value = 5.5
    wave.inputs["Distortion"].default_value = 6.0
    wave.inputs["Detail"].default_value = 2.0
    ramp = t.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*paint.lin("9A7A50"), 1)
    ramp.color_ramp.elements[1].color = (*paint.lin("C2A070"), 1)
    mixv = t.nodes.new("ShaderNodeMath")
    mixv.operation = "ADD"
    bump = t.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.5
    bump.inputs["Distance"].default_value = 0.02
    mul = t.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY_ADD"
    mul.inputs[1].default_value = 0.5
    mul.inputs[2].default_value = 0.0
    L = t.links.new
    L(coord.outputs["Object"], nz.inputs["Vector"])
    L(coord.outputs["Object"], grain.inputs["Vector"])
    L(coord.outputs["Object"], wave.inputs["Vector"])
    L(nz.outputs["Fac"], ramp.inputs["Fac"])
    L(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    L(grain.outputs["Fac"], mixv.inputs[0])
    L(wave.outputs["Fac"], mul.inputs[0])
    L(mul.outputs[0], mixv.inputs[1])
    L(mixv.outputs[0], bump.inputs["Height"])
    L(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.95
    mesh.materials.append(mat)


def preview_material(maps_prefix, tint=True):
    mat = bpy.data.materials.new(f"{PREFIX}_preview_{maps_prefix}_{int(tint)}")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    n, L = t.nodes.new, t.links.new
    out, bsdf = n("ShaderNodeOutputMaterial"), n("ShaderNodeBsdfPrincipled")
    L(bsdf.outputs["BSDF"], out.inputs["Surface"])

    def tex(name, colour):
        node = n("ShaderNodeTexImage")
        img = bpy.data.images.load(os.path.join(MAPS, f"{maps_prefix}_{name}.png"), check_existing=True)
        img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
        node.image = img
        node.interpolation = "Linear"
        return node

    base, nrm, orm = tex("base", True), tex("normal", False), tex("orm", False)
    nmap, sep = n("ShaderNodeNormalMap"), n("ShaderNodeSeparateColor")
    L(nrm.outputs["Color"], nmap.inputs["Color"])
    L(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    L(orm.outputs["Color"], sep.inputs["Color"])
    L(sep.outputs["Green"], bsdf.inputs["Roughness"])
    L(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    colour = base.outputs["Color"]
    if tint:
        vc = n("ShaderNodeVertexColor")
        vc.layer_name = "Color"
        vsep = n("ShaderNodeSeparateColor")
        L(vc.outputs["Color"], vsep.inputs["Color"])
        bw = n("ShaderNodeRGBToBW")
        L(base.outputs["Color"], bw.inputs["Color"])
        div = n("ShaderNodeMath")
        div.operation = "DIVIDE"
        L(bw.outputs["Val"], div.inputs[0])
        div.inputs[1].default_value = 0.6
        seat = n("ShaderNodeMix")
        seat.data_type = "RGBA"
        seat.blend_type = "MULTIPLY"
        seat.inputs[0].default_value = 1.0
        seat.inputs[6].default_value = (*paint.lin(SEAT), 1.0)
        L(div.outputs[0], seat.inputs[7])
        fin = n("ShaderNodeMix")
        fin.data_type = "RGBA"
        L(vsep.outputs["Red"], fin.inputs[0])
        L(base.outputs["Color"], fin.inputs[6])
        L(seat.outputs[2], fin.inputs[7])
        colour = fin.outputs[2]
    L(colour, bsdf.inputs["Base Color"])
    return mat


def load_model(wear):
    objs = ENTRY["build"](wear)
    mat = preview_material(f"wear{wear}")
    for o in objs:
        o.data.materials.clear()
        o.data.materials.append(mat)
    return objs


def clear_model():
    for o in list(bpy.data.objects):
        if o.name.startswith((PREFIX + "_", "smoke_", "anchor_", "hp_", "flash")):
            bpy.data.objects.remove(o, do_unlink=True)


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


def orbit(az, el, dist, target=TARGET, fov=0.5):
    a, e = math.radians(az), math.radians(el)
    off = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist
    return camera("cam", Vector(target) + off, target, fov)


def rts(path, distance, az=0.0, w=480, h=300):
    crop_fov = 2 * math.atan(math.tan(RTS_FOV / 2) * h / 1080)
    a = math.radians(az)
    off = Vector((math.sin(a) * math.cos(RTS_ELEV), -math.cos(a) * math.cos(RTS_ELEV), math.sin(RTS_ELEV))) * distance
    render(camera("cam", off, (0, 0, TARGET[2]), crop_fov), path, w, h, max(48, SAMPLES // 2))


def tile_images(paths, cols, out, scale=1):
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


def mask_material():
    mat = bpy.data.materials.new("team_mask")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    vc = t.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    sep = t.nodes.new("ShaderNodeSeparateColor")
    comb = t.nodes.new("ShaderNodeCombineColor")
    em = t.nodes.new("ShaderNodeEmission")
    out = t.nodes.new("ShaderNodeOutputMaterial")
    t.links.new(vc.outputs["Color"], sep.inputs["Color"])
    t.links.new(sep.outputs["Red"], comb.inputs["Red"])
    t.links.new(comb.outputs["Color"], em.inputs["Color"])
    t.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def team_share(objs, mask_name=None, azimuths=(0, 45, 90, 135, 180, 225, 270, 315)):
    """TEAM pixels over visible pixels from the RTS camera (22 tiles, 30 deg, 1080p), no ground, flat mask colours."""
    scene = bpy.context.scene
    saved = (scene.render.film_transparent, scene.view_settings.view_transform, scene.view_settings.look, scene.cycles.use_denoising, scene.cycles.samples)
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.cycles.use_denoising = False
    mat = mask_material()
    old = {}
    for o in objs:
        old[o] = list(o.data.materials)
        o.data.materials.clear()
        o.data.materials.append(mat)
    ground_obj = bpy.data.objects["ground"]
    ground_obj.hide_render = True
    shares = {}
    for az in azimuths:
        a = math.radians(az)
        off = Vector((math.sin(a) * math.cos(RTS_ELEV), -math.cos(a) * math.cos(RTS_ELEV), math.sin(RTS_ELEV))) * 22.0
        cam = camera("cam", off, TARGET, RTS_FOV)
        name = f"_mask_{az}.png"
        render(cam, name, 1920, 1080, 1)
        im = bpy.data.images.load(os.path.join(OUT, name))
        buf = np.empty(1920 * 1080 * 4, np.float32)
        im.pixels.foreach_get(buf)
        bpy.data.images.remove(im)
        px = buf.reshape(1080, 1920, 4)
        vis = px[..., 3] > 0.5
        team = vis & (px[..., 0] > 0.5)
        shares[az] = (int(vis.sum()), int(team.sum()))
        if az == 0 and mask_name:
            ys, xs = np.where(vis)
            y0, y1, x0, x1 = ys.min() - 4, ys.max() + 5, xs.min() - 4, xs.max() + 5
            crop = np.zeros((y1 - y0, x1 - x0, 4), np.float32)
            crop[..., :3] = 0.18
            crop[..., 3] = 1.0
            sub_vis, sub_team = vis[y0:y1, x0:x1], team[y0:y1, x0:x1]
            crop[sub_vis, :3] = (0.5, 0.5, 0.5)
            crop[sub_team, :3] = (0.2, 0.6, 1.0)
            img = bpy.data.images.new("m", crop.shape[1], crop.shape[0], alpha=True)
            img.pixels.foreach_set(crop.ravel())
            img.filepath_raw = os.path.join(OUT, mask_name)
            img.file_format = "PNG"
            img.save()
        os.remove(os.path.join(OUT, name))
    for o, mats in old.items():
        o.data.materials.clear()
        for m in mats:
            o.data.materials.append(m)
    ground_obj.hide_render = False
    scene.render.film_transparent, scene.view_settings.view_transform, scene.view_settings.look, scene.cycles.use_denoising, scene.cycles.samples = saved
    return shares


FLASH_LENGTH = 0.09
STATES = {100: "wear100", 60: "wear60", 25: "wear25", 0: "wreck"}
HERO_SIZE = (1200, 750)
CONTACT_TILE = 450
POSE_TILE = (360, 360)
WEAR_TILE = 450
RTS_TILE = (480, 300)


def node(name):
    return bpy.data.objects[f"{PREFIX}_{name}"]


def remember_rest():
    for obj in bpy.data.objects:
        if obj.name.startswith(PREFIX + "_") and "rest_location" not in obj:
            obj["rest_location"] = tuple(obj.location)
            obj["rest_rotation"] = tuple(obj.rotation_quaternion)


def reset_pose():
    remember_rest()
    for obj in bpy.data.objects:
        if "rest_location" in obj:
            obj.location = Vector(obj["rest_location"])
            obj.rotation_quaternion = Quaternion(obj["rest_rotation"])
    for o in list(bpy.data.objects):
        if o.name.startswith("flash"):
            bpy.data.objects.remove(o, do_unlink=True)


def set_node(name, degrees=0.0, shift=(0.0, 0.0, 0.0)):
    """Clip deltas in the node's own axes: the swing turns about the node's X, the shift follows the node's rotation."""
    obj = node(name)
    rest = Quaternion(obj["rest_rotation"])
    obj.rotation_quaternion = rest @ Quaternion((1.0, 0.0, 0.0), math.radians(degrees))
    obj.location = Vector(obj["rest_location"]) + rest @ Vector(shift)


def leg_points():
    legs = {}
    for name in ("leg_L", "leg_R"):
        obj = node(name)
        legs[name] = (np.array(obj.matrix_world.translation), np.array([obj.matrix_world @ v.co for v in obj.data.vertices]))
    return legs


def pose_walk(frame):
    reset_pose()
    legs = leg_points()
    for name in clip.walk_nodes(SPEC):
        set_node(name, clip.swing_degrees(SPEC, name, frame))
    set_node("hips", 0.0, (0.0, 0.0, -clip.lowest_foot(SPEC, legs, frame)))


def pose_fire():
    reset_pose()
    for name, (degrees, shift) in SPEC["fire"].items():
        set_node(name, degrees, shift)
    bpy.context.view_layer.update()
    muzzle = bpy.data.objects["anchor_muzzle"]
    add_flash(muzzle.matrix_world.translation, muzzle.matrix_world.to_quaternion() @ Vector((0, 1, 0)))


def add_flash(tip, direction):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.026, radius2=0.002, depth=FLASH_LENGTH,
                          matrix=Matrix.Rotation(math.radians(-90), 4, "X"))
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.024, matrix=Matrix.Translation((0, -0.03, 0)))
    mesh = bpy.data.meshes.new("flash")
    bm.to_mesh(mesh)
    bm.free()
    mat = bpy.data.materials.new("flash_mat")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    em = t.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (1.0, 0.92, 0.62, 1)
    em.inputs["Strength"].default_value = 12.0
    out = t.nodes.new("ShaderNodeOutputMaterial")
    t.links.new(em.outputs["Emission"], out.inputs["Surface"])
    mesh.materials.append(mat)
    obj = bpy.data.objects.new("flash", mesh)
    obj.location = tip + direction * FLASH_LENGTH / 2
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Vector((0, 1, 0)).rotation_difference(direction)
    bpy.context.scene.collection.objects.link(obj)
    light = bpy.data.lights.new("flash_l", "POINT")
    light.energy = 12.0
    light.color = (1.0, 0.85, 0.55)
    light.shadow_soft_size = 0.04
    lo = bpy.data.objects.new("flash_light", light)
    lo.location = tip + direction * 0.1 + Vector((0, 0, 0.02))
    bpy.context.scene.collection.objects.link(lo)


def render_hero():
    render(orbit(145, 24, 2.7), "hero_3q.png", *HERO_SIZE, SAMPLES * 2)


def render_contact():
    names = []
    for tag, (az, el) in {"front": (180, 12), "side": (90, 12), "rear": (0, 12), "three_quarter": (145, 28)}.items():
        render(orbit(az, el, 2.7), f"_c_{tag}.png", CONTACT_TILE, CONTACT_TILE)
        names.append(f"_c_{tag}.png")
    tile_images([names[2], names[3], names[0], names[1]], 2, "contact_sheet.png")
    remove_files(names)


def remove_files(names):
    for name in names:
        os.remove(os.path.join(OUT, name))


def render_rts():
    names = ["_rts_22.png", "_rts_48.png", "_rts_zoom.png"]
    for name, distance in zip(names, (22.0, 48.0, 6.5)):
        rts(name, distance, 0.0, *RTS_TILE)
    tile_images(names, 3, "rts.png")
    remove_files(names)


def render_pose():
    names = []
    for frame in range(data.FRAME_COUNT):
        pose_walk(frame)
        render(orbit(90, 14, 2.4), f"_p_walk{frame}.png", *POSE_TILE)
        names.append(f"_p_walk{frame}.png")
    for label, pose in (("rest", reset_pose), ("fired", pose_fire)):
        pose()
        render(orbit(125, 16, 2.4), f"_p_{label}.png", *POSE_TILE)
        names.append(f"_p_{label}.png")
    reset_pose()
    tile_images(names, 5, "pose_sheet.png")
    remove_files(names)


def team_area_share(objs):
    """Chapter 00 section 2.3: TEAM face area over the area of faces whose world normal has z > -0.2."""
    visible = team = 0.0
    for obj in objs:
        rotation = obj.matrix_world.to_3x3()
        colours = obj.data.color_attributes["Color"].data
        for poly in obj.data.polygons:
            if (rotation @ poly.normal).z <= -0.2:
                continue
            visible += poly.area
            if colours[poly.loop_start].color[0] > 0.5:
                team += poly.area
    return 100.0 * team / visible


def report_team(label, objs, mask_name=None):
    res = team_share(objs, mask_name)
    shares = {az: 100.0 * team / max(vis, 1) for az, (vis, team) in res.items()}
    per_az = " ".join(f"{az}:{share:.2f}%" for az, share in shares.items())
    print(f"TEAM_SHARE {label} rear(az0) {shares[0]:.2f}% mean8 {np.mean(list(shares.values())):.2f}% [{per_az}]")
    print(f"TEAM_AREA {label} {team_area_share(objs):.2f}%")


def model_objs():
    return [o for o in bpy.data.objects if o.name.startswith(PREFIX + "_") and o.type == "MESH"]


def render_hero_group():
    load_model(100)
    for name, step in (("hero", render_hero), ("contact", render_contact), ("rts", render_rts), ("pose", render_pose)):
        if want(name):
            step()
    clear_model()


def render_wear_states():
    sheet = []
    for wear, tag in STATES.items():
        if ONLY is not None and not {"wear", "team", f"wear{wear}"} & ONLY:
            continue
        load_model(wear)
        if want("wear"):
            render(orbit(150, 26, 2.6), f"_w_{tag}.png", WEAR_TILE, WEAR_TILE)
            sheet.append(f"_w_{tag}.png")
        if want("team"):
            report_team(tag, model_objs(), "team_mask_rts.png" if wear == 100 else None)
        clear_model()
    if len(sheet) == len(STATES):
        tile_images(sheet, 2, "wear_sheet.png")
        remove_files(sheet)


def main():
    setup_scene()
    if any(want(name) for name in ("hero", "contact", "rts", "pose")):
        render_hero_group()
    render_wear_states()
    print("RENDER_DONE")


if __name__ == "__main__":
    main()
