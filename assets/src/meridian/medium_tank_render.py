"""Cycles preview renders of the medium tank (CPU, denoised, warm low sun, sand ground, seat tint via TEAM mask).

blender -b --factory-startup --python medium_tank_render.py -- <outdir> [samples] [only=name,name]
Outputs: hero_3q, contact_sheet, rts*, rts_far*, wear_sheet, hp_reference in <outdir>.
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
OUT = os.path.abspath(args[0]) if args else "/tmp/medium_tank_renders"
SAMPLES = int(args[1]) if len(args) > 1 else 96
ONLY = set(args[2].split("=")[1].split(",")) if len(args) > 2 and args[2].startswith("only=") else None
os.makedirs(OUT, exist_ok=True)

import medium_tank_geo as geo
import medium_tank_paint as paint

SEAT = "3F9BFF"
FLASH_DEPTH = 0.34
MAPS = os.path.join(HERE, "medium_tank_maps")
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
    scene.view_settings.exposure = -0.6
    scene.render.image_settings.file_format = "PNG"
    world = bpy.data.worlds.new("preview_sky")
    world.use_nodes = True
    nodes = world.node_tree.nodes
    nodes.clear()
    bg = nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.90, 0.85, 0.78, 1.0)
    bg.inputs["Strength"].default_value = 0.52
    out = nodes.new("ShaderNodeOutputWorld")
    world.node_tree.links.new(bg.outputs["Background"], out.inputs["Surface"])
    scene.world = world
    sun = bpy.data.lights.new("key_sun", "SUN")
    sun.energy = 4.4
    sun.color = (1.0, 0.90, 0.76)
    sun.angle = math.radians(1.2)
    obj = bpy.data.objects.new("key_sun", sun)
    obj.rotation_euler = (math.radians(90 - 23), 0, math.radians(-34))
    scene.collection.objects.link(obj)
    fill = bpy.data.lights.new("fill_sun", "SUN")
    fill.energy = 0.5
    fill.color = (1.0, 0.92, 0.80)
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
    mat = bpy.data.materials.new(f"medium_tank_preview_{maps_prefix}_{int(tint)}")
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


def load_model(wear):
    ns = {"__file__": os.path.join(HERE, "medium_tank.py"), "WEAR": wear, "BUILD": False}
    exec(open(ns["__file__"]).read(), ns)
    objs = ns["build"](wear)
    mat = preview_material(f"wear{wear}")
    for o in objs:
        o.data.materials.clear()
        o.data.materials.append(mat)
    return objs


def clear_model():
    for o in list(bpy.data.objects):
        if o.name.startswith(("medium_tank_", "smoke_", "anchor_", "hp_")):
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


def orbit(az, el, dist, target=(0, 0.2, 0.3), fov=0.5):
    a, e = math.radians(az), math.radians(el)
    off = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist
    return camera("cam", Vector(target) + off, target, fov)


def rts(path, distance, az=0.0, target=(0, 0.2, 0.15)):
    w, h = 640, 360
    crop_fov = 2 * math.atan(math.tan(RTS_FOV / 2) * h / 1080)
    a = math.radians(az)
    off = Vector((math.sin(a) * math.cos(RTS_ELEV), -math.cos(a) * math.cos(RTS_ELEV), math.sin(RTS_ELEV))) * distance
    render(camera("cam", Vector(target) + off, target, crop_fov), path, w, h, max(48, SAMPLES // 2))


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



def set_pose(objs, fired):
    for o in objs:
        if o.name == "medium_tank_barrel":
            o.location.y = o.location.y + (-0.12 if fired else 0.0)
    for o in list(bpy.data.objects):
        if o.name == "medium_tank_flash":
            bpy.data.objects.remove(o, do_unlink=True)
    if not fired:
        return
    bpy.context.view_layer.update()
    muzzle = bpy.data.objects["anchor_muzzle"].matrix_world.translation.copy()
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.05, radius2=0.004, depth=FLASH_DEPTH)
    mesh = bpy.data.meshes.new("medium_tank_flash")
    bm.to_mesh(mesh)
    bm.free()
    flash = bpy.data.objects.new("medium_tank_flash", mesh)
    flash.rotation_euler = (math.radians(-90), 0, 0)
    flash.location = muzzle + Vector((0, FLASH_DEPTH / 2, 0))
    mat = bpy.data.materials.new("medium_tank_flash_mat")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    emit = nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (1.0, 0.86, 0.55, 1.0)
    emit.inputs["Strength"].default_value = 40.0
    out = nodes.new("ShaderNodeOutputMaterial")
    mat.node_tree.links.new(emit.outputs[0], out.inputs[0])
    mesh.materials.append(mat)
    bpy.context.scene.collection.objects.link(flash)


def mask_material():
    mat = bpy.data.materials.new("medium_tank_mask")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    vc = t.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    sep = t.nodes.new("ShaderNodeSeparateColor")
    t.links.new(vc.outputs["Color"], sep.inputs["Color"])
    mix = t.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs[6].default_value = (0.25, 0.25, 0.25, 1)
    mix.inputs[7].default_value = (1, 1, 1, 1)
    t.links.new(sep.outputs["Red"], mix.inputs[0])
    emit = t.nodes.new("ShaderNodeEmission")
    t.links.new(mix.outputs[2], emit.inputs["Color"])
    out = t.nodes.new("ShaderNodeOutputMaterial")
    t.links.new(emit.outputs[0], out.inputs[0])
    return mat


def team_share(objs, az, distance, tag):
    """Render TEAM faces white and every other model face grey on black, count pixels. Returns (share, tank_px)."""
    scene = bpy.context.scene
    saved = {o.name: list(o.data.materials) for o in objs}
    mm = mask_material()
    for o in objs:
        o.data.materials.clear()
        o.data.materials.append(mm)
    ground_obj = bpy.data.objects["ground"]
    ground_obj.hide_render = True
    black = bpy.data.worlds.new("black")
    black.use_nodes = True
    black.node_tree.nodes["Background"].inputs["Color"].default_value = (0, 0, 0, 1)
    world, scene.world = scene.world, black
    view, scene.view_settings.view_transform = scene.view_settings.view_transform, "Standard"
    look, scene.view_settings.look = scene.view_settings.look, "None"
    exposure, scene.view_settings.exposure = scene.view_settings.exposure, 0.0
    scene.cycles.use_denoising = False
    w, h = 1920, 1080
    a = math.radians(az)
    target = (0, 0.2, 0.15)
    off = Vector((math.sin(a) * math.cos(RTS_ELEV), -math.cos(a) * math.cos(RTS_ELEV), math.sin(RTS_ELEV))) * distance
    path = f"_mask_{tag}.png"
    render(camera("cam", Vector(target) + off, target, RTS_FOV), path, w, h, 4)
    img = bpy.data.images.load(os.path.join(OUT, path))
    buf = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(buf)
    bpy.data.images.remove(img)
    os.remove(os.path.join(OUT, path))
    lum = buf.reshape(h, w, 4)[..., 0]
    team = int((lum > 0.80).sum())
    other = int(((lum > 0.03) & (lum <= 0.80)).sum())
    ground_obj.hide_render = False
    scene.world = world
    scene.view_settings.view_transform = view
    scene.view_settings.look = look
    scene.view_settings.exposure = exposure
    scene.cycles.use_denoising = True
    for o in objs:
        o.data.materials.clear()
        for m in saved[o.name]:
            o.data.materials.append(m)
    return team / max(1, team + other), team + other


def want(name):
    return ONLY is None or name in ONLY or (name == "wear" and any(o.startswith("wear") for o in ONLY))


def main():
    setup_scene()
    states = {100: "wear100", 60: "wear60", 25: "wear25", 0: "wreck"}
    if want("hero") or want("contact") or want("rts") or want("team") or want("fired"):
        objs = load_model(100)
        if want("team"):
            rows = []
            for az in (0, 45, 90, 135, 180, 270):
                for dist in (22.0, 48.0):
                    share, px = team_share(objs, az, dist, f"{az}_{int(dist)}")
                    rows.append(f"az={az} dist={int(dist)} team_share={share * 100:.1f}% tank_px={px}")
            open(os.path.join(OUT, "team_share.txt"), "w").write("\n".join(rows) + "\n")
            print("\n".join(rows))
        if want("hero"):
            render(orbit(150, 24, 3.0), "hero_3q.png", 1600, 1000, SAMPLES * 2)
            render(orbit(-35, 26, 3.0), "hero_rear.png", 1600, 1000, SAMPLES * 2)
        if want("contact"):
            names = []
            for tag, (az, el) in {"front": (180, 12), "side": (90, 12), "rear": (0, 14), "top": (0, 70)}.items():
                render(orbit(az, el, 4.2, fov=0.5), f"_c_{tag}.png", 640, 640)
                names.append(f"_c_{tag}.png")
            tile_images([names[2], names[3], names[0], names[1]], 2, "contact_sheet.png")
            for nme in names:
                os.remove(os.path.join(OUT, nme))
        if want("rts"):
            rts("rts.png", 22.0)
            rts("rts_far.png", 48.0)
            rts("rts_rot135.png", 22.0, 135)
            rts("rts_rot270.png", 22.0, 270)
        if want("fired"):
            names = []
            for fired in (False, True):
                set_pose(objs, fired)
                label = "fired" if fired else "rest"
                render(orbit(125, 18, 4.0), f"pose_{label}.png", 900, 600)
                render(orbit(-35, 28, 4.0), f"pose_{label}_rear.png", 900, 600)
                rts(f"rts_{label}.png", 22.0, 20)
                names += [f"pose_{label}.png", f"pose_{label}_rear.png"]
            tile_images(names, 2, "pose_sheet.png")
            set_pose(objs, False)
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
        render(orbit(150, 24, 4.0), "hp_reference.png", 1600, 1000, SAMPLES * 2)
        clear_model()
    if want("wear"):
        sheet = []
        for wear, tag in states.items():
            if ONLY is not None and "wear" not in ONLY and f"wear{wear}" not in ONLY:
                continue
            objs = load_model(wear)
            rts(f"rts_{tag}.png", 22.0)
            rts(f"rts_far_{tag}.png", 48.0)
            rts(f"rts_rear_{tag}.png", 22.0, 20)
            render(orbit(-40, 28, 3.8, fov=0.5), f"wear_{tag}.png", 800, 800)
            sheet.append(f"wear_{tag}.png")
            clear_model()
        if len(sheet) == 4:
            tile_images(sheet, 2, "wear_sheet.png")
    print("RENDER_DONE")


main()
