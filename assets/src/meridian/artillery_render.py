"""Cycles preview renders of the artillery (CPU, denoised, warm low sun, sand ground, seat tint via TEAM mask).

blender -b --factory-startup --python artillery_render.py -- <outdir> [samples] [only=name,name]
Outputs in <outdir>: hero_3q, contact_sheet, rts*, rts_far*, wear_sheet, anim_sheet (stowed, deploy, aim, fire), hero_fire_*, hp_reference. only=team prints TEAM_SHARE.
The seat tint exists only in this preview material; the exported GLB keeps the neutral grey TEAM zone.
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
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = os.path.abspath(args[0]) if args else "/tmp/artillery_renders"
SAMPLES = int(args[1]) if len(args) > 1 else 96
ONLY = set(args[2].split("=")[1].split(",")) if len(args) > 2 and args[2].startswith("only=") else None
os.makedirs(OUT, exist_ok=True)

import artillery_geo as geo
import artillery_paint as paint
import artillery_pose as pose_module

SEAT = "3F9BFF"
MAPS = os.path.join(HERE, "artillery_maps")
RTS_ELEV = math.radians(30)
RTS_FOV = 0.8
TILE_M = 5.0


def lin(h):
    return paint.lin(h)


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
    scene.view_settings.exposure = -0.15
    scene.render.image_settings.file_format = "PNG"
    world = bpy.data.worlds.new("preview_sky")
    world.use_nodes = True
    nodes = world.node_tree.nodes
    nodes.clear()
    bg = nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (*lin("B8B2A8"), 1.0)
    bg.inputs["Strength"].default_value = 0.6
    out = nodes.new("ShaderNodeOutputWorld")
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
    fill.energy = 1.1
    fill.color = (1.0, 0.92, 0.82)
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
    ramp.color_ramp.elements[0].color = (*lin("9A7A50"), 1)
    ramp.color_ramp.elements[1].color = (*lin("C2A070"), 1)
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
    mat = bpy.data.materials.new(f"artillery_preview_{maps_prefix}_{int(tint)}")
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
        seat.inputs[6].default_value = (*lin(SEAT), 1.0)
        L(div.outputs[0], seat.inputs[7])
        fin = n("ShaderNodeMix")
        fin.data_type = "RGBA"
        L(vsep.outputs["Red"], fin.inputs[0])
        L(base.outputs["Color"], fin.inputs[6])
        L(seat.outputs[2], fin.inputs[7])
        colour = fin.outputs[2]
    L(colour, bsdf.inputs["Base Color"])
    return mat


def load_model(wear, pose="stowed"):
    ns = {"__file__": os.path.join(HERE, "artillery.py"), "WEAR": wear, "BUILD": False}
    exec(open(ns["__file__"]).read(), ns)
    objs = ns["build"](wear)
    pose_module.apply(pose)
    mat = preview_material(f"wear{wear}")
    for o in objs:
        o.data.materials.clear()
        o.data.materials.append(mat)
    return objs


def clear_model():
    for o in list(bpy.data.objects):
        if o.name.startswith(("artillery_", "smoke_", "anchor_", "hp_")):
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


def orbit(az, el, dist, target=(0, 0, 0.3), fov=0.5):
    a, e = math.radians(az), math.radians(el)
    off = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist
    return camera("cam", Vector(target) + off, target, fov)


def rts(path, distance, az=0.0):
    w, h = 640, 360
    crop_fov = 2 * math.atan(math.tan(RTS_FOV / 2) * h / 1080)
    a = math.radians(az)
    off = Vector((math.sin(a) * math.cos(RTS_ELEV), -math.cos(a) * math.cos(RTS_ELEV), math.sin(RTS_ELEV))) * distance
    render(camera("cam", off, (0, 0, 0), crop_fov), path, w, h, max(48, SAMPLES // 2))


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
    return (ONLY is None and name not in ("team", "fire")) or (ONLY is not None and (name in ONLY or (name == "wear" and any(o.startswith("wear") for o in ONLY))))


def team_mask_material():
    mat = bpy.data.materials.new("team_mask")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    vc = t.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    sep = t.nodes.new("ShaderNodeSeparateColor")
    t.links.new(vc.outputs["Color"], sep.inputs["Color"])
    mix = t.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs[6].default_value = (0.2, 0.2, 0.2, 1)
    mix.inputs[7].default_value = (1.0, 0.0, 0.0, 1)
    t.links.new(sep.outputs["Red"], mix.inputs[0])
    em = t.nodes.new("ShaderNodeEmission")
    t.links.new(mix.outputs[2], em.inputs["Color"])
    out = t.nodes.new("ShaderNodeOutputMaterial")
    t.links.new(em.outputs[0], out.inputs["Surface"])
    return mat


def measure_team(az, wear=100, pose="stowed", distance=22.0):
    objs = load_model(wear, pose)
    mask = team_mask_material()
    for o in objs:
        o.data.materials.clear()
        o.data.materials.append(mask)
    scene = bpy.context.scene
    saved = (scene.render.film_transparent, scene.view_settings.view_transform, scene.cycles.samples, scene.cycles.use_denoising, scene.render.filter_size)
    scene.render.film_transparent = True
    bpy.data.objects["ground"].hide_render = True
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.cycles.use_denoising = False
    scene.render.filter_size = 0.01
    a = math.radians(az)
    off = Vector((math.sin(a) * math.cos(RTS_ELEV), -math.cos(a) * math.cos(RTS_ELEV), math.sin(RTS_ELEV))) * distance
    name = f"team_mask_{az}_{wear}.png"
    render(camera("cam", off, (0, 0, 0), RTS_FOV), name, 1920, 1080, 4)
    im = bpy.data.images.load(os.path.join(OUT, name))
    buf = np.empty(1920 * 1080 * 4, np.float32)
    im.pixels.foreach_get(buf)
    px = buf.reshape(-1, 4)
    vis = px[:, 3] > 0.5
    team = vis & (px[:, 0] > 0.5) & (px[:, 1] < 0.2)
    share = team.sum() / max(1, vis.sum())
    bpy.data.images.remove(im)
    scene.render.film_transparent, scene.view_settings.view_transform, scene.cycles.samples, scene.cycles.use_denoising, scene.render.filter_size = saved
    scene.view_settings.look = "AgX - Punchy"
    bpy.data.objects["ground"].hide_render = False
    clear_model()
    print(f"TEAM_SHARE az={az} wear={wear} pose={pose} {share:.4f} visible_px={int(vis.sum())}")
    return share


def main():
    setup_scene()
    states = {100: "wear100", 60: "wear60", 25: "wear25", 0: "wreck"}
    if want("team"):
        shares = [measure_team(az) for az in (0, 45, 90, 135, 180, 270)]
        print("TEAM_SHARE_MEAN", sum(shares) / len(shares))
        measure_team(0, 100, "fire")
        measure_team(180, 100, "fire")
        for wear in (60, 25, 0):
            shares = [measure_team(az, wear) for az in (0, 45, 90, 135, 180, 270)]
            print(f"TEAM_SHARE_MEAN wear={wear}", sum(shares) / len(shares))
    if want("hero") or want("contact") or want("rts"):
        load_model(100)
        if want("hero"):
            render(orbit(145, 24, 3.6, target=(0, 0.05, 0.3)), "hero_3q.png", 1600, 1000, SAMPLES * 2)
            render(orbit(-35, 26, 3.6, target=(0, 0.05, 0.3)), "hero_rear.png", 1600, 1000, SAMPLES * 2)
        if want("contact"):
            names = []
            for tag, (az, el) in {"front": (180, 12), "side": (90, 12), "rear": (0, 12), "three_quarter": (145, 28)}.items():
                render(orbit(az, el, 3.8, target=(0, 0.05, 0.3), fov=0.5), f"_c_{tag}.png", 640, 640)
                names.append(f"_c_{tag}.png")
            tile_images([names[2], names[3], names[0], names[1]], 2, "contact_sheet.png")
            for nme in names:
                os.remove(os.path.join(OUT, nme))
        if want("rts"):
            rts("rts.png", 22.0)
            rts("rts_far.png", 48.0)
            rts("rts_rot135.png", 22.0, 135)
        clear_model()
    if want("fire"):
        names = []
        for pose in ("stowed", "deploy", "aim", "fire"):
            load_model(100, pose)
            render(orbit(-40, 20, 4.0, target=(0, -0.1, 0.3), fov=0.5), f"_a_{pose}.png", 800, 600)
            render(orbit(80, 14, 4.2, target=(0, -0.1, 0.35), fov=0.5), f"_s_{pose}.png", 800, 600)
            names.append(f"_a_{pose}.png")
            if pose in ("stowed", "fire"):
                rts(f"rts_{pose}.png", 22.0)
                rts(f"rts_far_{pose}.png", 48.0)
                rts(f"rts_rot135_{pose}.png", 22.0, 135)
            clear_model()
        tile_images(names + [f"_s_{p}.png" for p in ("stowed", "deploy", "aim", "fire")], 4, "anim_sheet.png")
        for pose in ("stowed", "deploy", "aim", "fire"):
            os.remove(os.path.join(OUT, f"_a_{pose}.png"))
            os.remove(os.path.join(OUT, f"_s_{pose}.png"))
        load_model(100, "fire")
        render(orbit(145, 24, 3.8, target=(0, -0.1, 0.3)), "hero_fire_3q.png", 1600, 1000, SAMPLES * 2)
        render(orbit(-35, 26, 3.8, target=(0, -0.1, 0.3)), "hero_fire_rear.png", 1600, 1000, SAMPLES * 2)
        clear_model()
    if want("hp"):
        material = paint.build_material(100, shaded=True, seat=SEAT)
        parts, _ = geo.build(True, 100)
        for part in parts:
            mesh = bpy.data.meshes.new(f"hp_{part.name}")
            part.bm.to_mesh(mesh)
            obj = bpy.data.objects.new(f"hp_{part.name}", mesh)
            mesh.materials.append(material)
            bpy.context.scene.collection.objects.link(obj)
        render(orbit(145, 24, 3.6, target=(0, 0.05, 0.3)), "hp_reference.png", 1600, 1000, SAMPLES * 2)
        clear_model()
    if want("wear"):
        sheet = []
        for wear, tag in states.items():
            if ONLY is not None and "wear" not in ONLY and f"wear{wear}" not in ONLY:
                continue
            load_model(wear)
            rts(f"rts_{tag}.png", 22.0)
            rts(f"rts_far_{tag}.png", 48.0)
            rts(f"rts_rot135_{tag}.png", 22.0, 135)
            render(orbit(-35, 28, 3.6, target=(0, 0.05, 0.3), fov=0.5), f"wear_{tag}.png", 800, 800)
            sheet.append(f"wear_{tag}.png")
            clear_model()
        if len(sheet) == 4:
            tile_images(sheet, 2, "wear_sheet.png")
    print("RENDER_DONE")


if __name__ == "__main__":
    main()
