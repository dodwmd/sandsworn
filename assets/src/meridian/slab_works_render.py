"""Cycles preview renders of the slab-works (CPU, denoised, warm low sun, sand ground, seat tint via TEAM mask).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python slab_works_render.py -- <outdir> [samples] [only=name,name]
only picks from hero, contact, rts, pose, team, hp, wear (default all). Outputs in <outdir>:
  hero_3q, hero_rear, contact_sheet, rts, rts_far, rts_zoom, rts_rot135, pose_rest, pose_working, pose_sheet, team_mask_rts,
  hp_reference, wear_<state>, wear_rear_<state>, rts*_<state>, wear_sheet.
The TEAM share (pixels at the RTS camera, rear view and the mean of 8 azimuths per wear state) and the TEAM surface area share
(chapter 00 section 2.3) are printed as TEAM_SHARE and TEAM_AREA lines. The seat tint exists only in this preview material; the
exported GLB keeps the neutral grey TEAM zone. The pose sheet moves the door node up 0.3 tile and the gantry carriage 0.4 tile.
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
OUT = os.path.abspath(args[0]) if args else "/tmp/slab_works_renders"
SAMPLES = int(args[1]) if len(args) > 1 else 96
ONLY = set(args[2].split("=")[1].split(",")) if len(args) > 2 and args[2].startswith("only=") else None
os.makedirs(OUT, exist_ok=True)

import slab_works_geo as geo
import slab_works_paint as paint
from harvester_paint import lin

SEAT = "3F9BFF"
MAPS = os.path.join(HERE, "slab_works_maps")
RTS_ELEV = math.radians(30)
RTS_FOV = 0.8
TILE_M = 6.0
DOOR_RISE, GANTRY_TRAVEL = 0.3, 0.4
CENTRE = (0, 0, 0.55)
STATES = {100: "wear100", 60: "wear60", 25: "wear25", 0: "wreck"}
HERO_SIZE, CONTACT_TILE, POSE_TILE, WEAR_TILE = (1200, 750), 450, (700, 560), 450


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
    scene.view_settings.exposure = -0.6
    scene.render.image_settings.file_format = "PNG"
    scene.world = sky_world()
    add_lights(scene)
    ground()


def sky_world():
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
    return world


def add_lights(scene):
    for name, energy, colour, elevation, azimuth, angle in (
        ("key_sun", 4.4, (1.0, 0.78, 0.52), 23, -34, 1.2),
        ("fill_sun", 0.5, (1.0, 0.93, 0.84), 50, 140, 5.0),
    ):
        sun = bpy.data.lights.new(name, "SUN")
        sun.energy, sun.color, sun.angle = energy, colour, math.radians(angle)
        obj = bpy.data.objects.new(name, sun)
        obj.rotation_euler = (math.radians(90 - elevation), 0, math.radians(azimuth))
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
    nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value = 3.0, 6.0
    grain = t.nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value, grain.inputs["Detail"].default_value = 700.0, 2.0
    wave = t.nodes.new("ShaderNodeTexWave")
    wave.inputs["Scale"].default_value, wave.inputs["Distortion"].default_value, wave.inputs["Detail"].default_value = 5.5, 6.0, 2.0
    ramp = t.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*lin("9A7A50"), 1)
    ramp.color_ramp.elements[1].color = (*lin("C2A070"), 1)
    mixv = t.nodes.new("ShaderNodeMath")
    mixv.operation = "ADD"
    bump = t.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.5, 0.02
    mul = t.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY_ADD"
    mul.inputs[1].default_value, mul.inputs[2].default_value = 0.5, 0.0
    link = t.links.new
    for node in (nz, grain, wave):
        link(coord.outputs["Object"], node.inputs["Vector"])
    link(nz.outputs["Fac"], ramp.inputs["Fac"])
    link(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    link(grain.outputs["Fac"], mixv.inputs[0])
    link(wave.outputs["Fac"], mul.inputs[0])
    link(mul.outputs[0], mixv.inputs[1])
    link(mixv.outputs[0], bump.inputs["Height"])
    link(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.95
    mesh.materials.append(mat)


def preview_material(maps_prefix, tint=True, maps=MAPS):
    mat = bpy.data.materials.new(f"slab_works_preview_{maps_prefix}_{int(tint)}")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    n, L = t.nodes.new, t.links.new
    out, bsdf = n("ShaderNodeOutputMaterial"), n("ShaderNodeBsdfPrincipled")
    L(bsdf.outputs["BSDF"], out.inputs["Surface"])

    def tex(name, colour):
        node = n("ShaderNodeTexImage")
        img = bpy.data.images.load(os.path.join(maps, f"{maps_prefix}_{name}.png"), check_existing=True)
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
        colour = seat_tint(n, L, base)
    L(colour, bsdf.inputs["Base Color"])
    return mat


def seat_tint(n, L, base):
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
    seat.data_type, seat.blend_type = "RGBA", "MULTIPLY"
    seat.inputs[0].default_value = 1.0
    seat.inputs[6].default_value = (*lin(SEAT), 1.0)
    L(div.outputs[0], seat.inputs[7])
    fin = n("ShaderNodeMix")
    fin.data_type = "RGBA"
    L(vsep.outputs["Red"], fin.inputs[0])
    L(base.outputs["Color"], fin.inputs[6])
    L(seat.outputs[2], fin.inputs[7])
    return fin.outputs[2]


def load_model(wear):
    ns = {"__file__": os.path.join(HERE, "slab_works.py"), "WEAR": wear, "BUILD": False}
    exec(open(ns["__file__"]).read(), ns)
    objs = ns["build"](wear)
    mat = preview_material(f"wear{wear}")
    for o in objs:
        o.data.materials.clear()
        o.data.materials.append(mat)
    return objs


def clear_model():
    for o in list(bpy.data.objects):
        if o.name.startswith(("slab_works_", "smoke_", "anchor_", "hp_")):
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


def view_offset(az, el, dist):
    a, e = math.radians(az), math.radians(el)
    return Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist


def orbit(az, el, dist, target=CENTRE, fov=0.5):
    return camera("cam", Vector(target) + view_offset(az, el, dist), target, fov)


def rts(path, distance, az=0.0, w=480, h=300):
    crop_fov = 2 * math.atan(math.tan(RTS_FOV / 2) * h / 1080)
    render(camera("cam", view_offset(az, math.degrees(RTS_ELEV), distance), (0, 0, 0), crop_fov), path, w, h, max(48, SAMPLES // 2))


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


def mask_material():
    mat = bpy.data.materials.new("team_mask")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    vc = t.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    sep, comb = t.nodes.new("ShaderNodeSeparateColor"), t.nodes.new("ShaderNodeCombineColor")
    em, out = t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeOutputMaterial")
    t.links.new(vc.outputs["Color"], sep.inputs["Color"])
    t.links.new(sep.outputs["Red"], comb.inputs["Red"])
    t.links.new(comb.outputs["Color"], em.inputs["Color"])
    t.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def masked_pixels(az):
    """(model pixels, TEAM pixels, TEAM-mask image) of one flat-mask render from the RTS camera at azimuth `az`."""
    cam = camera("cam", view_offset(az, math.degrees(RTS_ELEV), 22.0), (0, 0, 0.2), RTS_FOV)
    name = f"_mask_{az}.png"
    render(cam, name, 1920, 1080, 1)
    im = bpy.data.images.load(os.path.join(OUT, name))
    buf = np.empty(1920 * 1080 * 4, np.float32)
    im.pixels.foreach_get(buf)
    bpy.data.images.remove(im)
    os.remove(os.path.join(OUT, name))
    px = buf.reshape(1080, 1920, 4)
    vis = px[..., 3] > 0.5
    return vis, vis & (px[..., 0] > 0.5)


def save_mask_crop(vis, team, path):
    ys, xs = np.where(vis)
    y0, y1, x0, x1 = ys.min() - 4, ys.max() + 5, xs.min() - 4, xs.max() + 5
    crop = np.zeros((y1 - y0, x1 - x0, 4), np.float32)
    crop[..., :3], crop[..., 3] = 0.18, 1.0
    crop[vis[y0:y1, x0:x1], :3] = (0.5, 0.5, 0.5)
    crop[team[y0:y1, x0:x1], :3] = (0.2, 0.6, 1.0)
    img = bpy.data.images.new("m", crop.shape[1], crop.shape[0], alpha=True)
    img.pixels.foreach_set(crop.ravel())
    img.filepath_raw = os.path.join(OUT, path)
    img.file_format = "PNG"
    img.save()


def team_share(objs, mask_name=None, azimuths=(0, 45, 90, 135, 180, 225, 270, 315)):
    """TEAM pixels over visible pixels from the RTS camera (22 tiles, 30 deg, 1080p), no ground, flat mask colours."""
    scene = bpy.context.scene
    saved = (scene.render.film_transparent, scene.view_settings.view_transform, scene.view_settings.look, scene.cycles.use_denoising)
    scene.render.film_transparent = True
    scene.view_settings.view_transform, scene.view_settings.look = "Standard", "None"
    scene.cycles.use_denoising = False
    mat = mask_material()
    old = {o: list(o.data.materials) for o in objs}
    for o in objs:
        o.data.materials.clear()
        o.data.materials.append(mat)
    bpy.data.objects["ground"].hide_render = True
    shares = {}
    for az in azimuths:
        vis, team = masked_pixels(az)
        shares[az] = (int(vis.sum()), int(team.sum()))
        if az == 0 and mask_name:
            save_mask_crop(vis, team, mask_name)
    for o, mats in old.items():
        o.data.materials.clear()
        for m in mats:
            o.data.materials.append(m)
    bpy.data.objects["ground"].hide_render = False
    scene.render.film_transparent, scene.view_settings.view_transform, scene.view_settings.look, scene.cycles.use_denoising = saved
    return shares


def pose(working):
    """The door node rises 0.3 tile and the carriage node travels 0.4 tile; both are plain node moves from the rest pose."""
    for name, delta in (("slab_works_gate_door", (0, 0, DOOR_RISE)), ("slab_works_gantry", (0, GANTRY_TRAVEL, 0))):
        obj = bpy.data.objects[name]
        if "rest_location" not in obj:
            obj["rest_location"] = tuple(obj.location)
        obj.location = Vector(obj["rest_location"]) + (Vector(delta) if working else Vector())
    bpy.context.view_layer.update()


def render_hero():
    render(orbit(-35, 24, 7.5), "hero_3q.png", *HERO_SIZE, SAMPLES * 2)
    render(orbit(145, 24, 7.5), "hero_rear.png", *HERO_SIZE, SAMPLES * 2)


def render_contact():
    names = []
    for tag, (az, el) in {"front": (180, 12), "side": (90, 12), "rear": (0, 12), "three_quarter": (145, 28)}.items():
        render(orbit(az, el, 7.5), f"_c_{tag}.png", CONTACT_TILE, CONTACT_TILE)
        names.append(f"_c_{tag}.png")
    tile_images([names[2], names[3], names[0], names[1]], 2, "contact_sheet.png")
    for name in names:
        os.remove(os.path.join(OUT, name))


def render_rts():
    rts("rts.png", 22.0)
    rts("rts_far.png", 48.0)
    rts("rts_zoom.png", 9.0, 0.0, 640, 400)
    rts("rts_rot135.png", 22.0, 135)


def render_pose():
    names = []
    for label, working in (("rest", False), ("working", True)):
        pose(working)
        render(orbit(-20, 14, 5.5, target=(-0.1, -0.2, 0.55)), f"pose_{label}.png", *POSE_TILE)
        render(orbit(0, 38, 5.5, target=(-0.1, 0.0, 0.55)), f"pose_{label}_top.png", *POSE_TILE)
        names.append(f"pose_{label}.png")
    pose(False)
    tile_images(names, 2, "pose_sheet.png")


def render_hp_reference():
    material = paint.build_material(100, shaded=True, seat=SEAT)
    parts, _ = geo.build(True, 100)
    for part in parts:
        mesh = bpy.data.meshes.new(f"hp_{part.name}")
        part.bm.to_mesh(mesh)
        obj = bpy.data.objects.new(f"hp_{part.name}", mesh)
        mesh.materials.append(material)
        bpy.context.scene.collection.objects.link(obj)
    render(orbit(145, 24, 7.5), "hp_reference.png", *HERO_SIZE, SAMPLES * 2)
    clear_model()


def render_wear_state(tag):
    rts(f"rts_{tag}.png", 22.0)
    rts(f"rts_far_{tag}.png", 48.0)
    rts(f"rts_zoom_{tag}.png", 9.0, 0.0, 640, 400)
    render(orbit(150, 26, 7.5), f"wear_{tag}.png", WEAR_TILE, WEAR_TILE)
    render(orbit(-35, 26, 7.5), f"wear_rear_{tag}.png", WEAR_TILE, WEAR_TILE)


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
    return [o for o in bpy.data.objects if o.name.startswith("slab_works_") and o.type == "MESH"]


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
            render_wear_state(tag)
            sheet.append(f"wear_{tag}.png")
        if want("team"):
            report_team(tag, model_objs(), "team_mask_rts.png" if wear == 100 else None)
        clear_model()
    if len(sheet) == len(STATES):
        tile_images(sheet, 2, "wear_sheet.png")


def main():
    setup_scene()
    if any(want(name) for name in ("hero", "contact", "rts", "pose")):
        render_hero_group()
    if want("hp"):
        render_hp_reference()
    render_wear_states()
    print("RENDER_DONE")


if __name__ == "__main__":
    main()
