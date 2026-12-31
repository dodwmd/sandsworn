"""Cycles preview renders of the lifter (CPU, denoised, warm low sun, sand ground, seat tint via TEAM mask).

blender -b --factory-startup --python lifter_render.py -- <outdir> [samples] [only=name,name]
Outputs: hero_3q, contact_sheet, rts*, rts_far*, wear_sheet, pose_sheet, flight_hero, team_share.txt, hp_reference in <outdir>.
only= takes hero, contact, rts, team, flight, poses, hp, wear.
The seat tint exists only in this preview material; the exported GLB keeps the neutral grey TEAM zone.
"""

import json
import math
import os
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = os.path.abspath(args[0]) if args else "/tmp/lifter_renders"
SAMPLES = int(args[1]) if len(args) > 1 else 96
ONLY = set(args[2].split("=")[1].split(",")) if len(args) > 2 and args[2].startswith("only=") else None
os.makedirs(OUT, exist_ok=True)

import lifter_geo as geo
import lifter_paint as paint

SEAT = "3F9BFF"
MAPS = os.path.join(HERE, "lifter_maps")
RTS_ELEV = math.radians(30)
RTS_FOV = 0.8
TILE_M = 6.0


def lin(h):
    return paint.lin(h)


def setup_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = TILE_M
    scene.render.engine = "CYCLES"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 6
    cyc = scene.cycles
    cyc.device = "CPU"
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
    world.node_tree.links.new(sky.outputs["Color"], bg.inputs["Color"])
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
    fill.color = (0.85, 0.9, 1.0)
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
    mat = bpy.data.materials.new(f"lifter_preview_{maps_prefix}_{int(tint)}")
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
    ns = {"__file__": os.path.join(HERE, "lifter.py"), "WEAR": wear, "BUILD": False}
    exec(open(ns["__file__"]).read(), ns)
    objs = ns["build"](wear)
    mat = preview_material(f"wear{wear}")
    for o in objs:
        o.data.materials.clear()
        o.data.materials.append(mat)
    return objs


def clear_model():
    for o in list(bpy.data.objects):
        if o.name.startswith(("lifter_", "smoke_", "anchor_", "hp_")):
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


HARVESTER_GLB = os.path.join(HERE, "..", "..", "..", "public", "models", "meridian", "units", "harvester.glb")
FLIGHT = dict(legs=78, hook=14, alt=0.8)
LANDED = dict(legs=0, hook=0, alt=0.0)


def want(name):
    return ONLY is None or name in ONLY


def mask_material():
    mat = bpy.data.materials.new("team_mask")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    n, L = t.nodes.new, t.links.new
    vc, sep, comb = n("ShaderNodeVertexColor"), n("ShaderNodeSeparateColor"), n("ShaderNodeCombineColor")
    emit, out = n("ShaderNodeEmission"), n("ShaderNodeOutputMaterial")
    vc.layer_name = "Color"
    L(vc.outputs["Color"], sep.inputs["Color"])
    for name in ("Red", "Green", "Blue"):
        L(sep.outputs["Red"], comb.inputs[name])
    L(comb.outputs["Color"], emit.inputs["Color"])
    L(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def read_pixels(path):
    im = bpy.data.images.load(path)
    w, h = im.size
    buf = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(buf)
    bpy.data.images.remove(im)
    return buf.reshape(h, w, 4)


def mask_scene(on):
    scene = bpy.context.scene
    bpy.data.objects["ground"].hide_render = on
    scene.render.film_transparent = on
    scene.view_settings.view_transform = "Standard" if on else "AgX"
    scene.view_settings.exposure = 0.0 if on else -0.6
    scene.cycles.use_denoising = not on


def team_share(objs, azimuths=(0, 45, 90, 135, 180, 225, 270, 315)):
    """Share of covered pixels that are TEAM, from the RTS camera at 30 degrees elevation, per azimuth."""
    saved = {o.name: list(o.data.materials) for o in objs}
    mask = mask_material()
    for o in objs:
        o.data.materials.clear()
        o.data.materials.append(mask)
    mask_scene(True)
    out = {}
    for az in azimuths:
        a = math.radians(az)
        off = Vector((math.sin(a) * math.cos(RTS_ELEV), -math.cos(a) * math.cos(RTS_ELEV), math.sin(RTS_ELEV))) * 22.0
        w, h = 1280, 720
        crop_fov = 2 * math.atan(math.tan(RTS_FOV / 2) * h / 1080 * 0.5)
        render(camera("cam", off, (0, 0, 0), crop_fov), "_mask.png", w, h, 8)
        px = read_pixels(os.path.join(OUT, "_mask.png"))
        cover = px[..., 3] > 0.5
        out[az] = float((px[..., 0] * cover).sum() / max(cover.sum(), 1))
        os.remove(os.path.join(OUT, "_mask.png"))
    mask_scene(False)
    for o in objs:
        o.data.materials.clear()
        for m in saved[o.name]:
            o.data.materials.append(m)
    return out


def home(objs):
    for o in objs:
        if "home" not in o:
            o["home"] = tuple(o.location)
            o["home_rot"] = tuple(o.rotation_euler)


def pose(objs, legs=0.0, hook=0.0, alt=0.0):
    """Landed pose is the rest pose. legs in degrees folded inward, hook in degrees closed inward, alt in tiles."""
    home(objs)
    for o in objs:
        h, r = o["home"], o["home_rot"]
        o.location = (h[0], h[1], h[2] + alt)
        o.rotation_euler = r
        inward = 1 if o.name[-1] == "R" else -1
        if o.name.startswith("lifter_leg_"):
            o.rotation_euler = (r[0], r[1] + math.radians(legs * inward), r[2])
        if o.name.startswith("lifter_hook_"):
            o.rotation_euler = (r[0], r[1] + math.radians(hook * inward), r[2])


def blur_material():
    mat = bpy.data.materials.new("rotor_blur")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    n, L = t.nodes.new, t.links.new
    diff, clear, mix, out = n("ShaderNodeBsdfDiffuse"), n("ShaderNodeBsdfTransparent"), n("ShaderNodeMixShader"), n("ShaderNodeOutputMaterial")
    diff.inputs["Color"].default_value = (*lin("3A3835"), 1)
    mix.inputs[0].default_value = 0.52
    L(clear.outputs[0], mix.inputs[1])
    L(diff.outputs[0], mix.inputs[2])
    L(mix.outputs[0], out.inputs["Surface"])
    return mat


def spin(objs):
    """Preview-only blur: a translucent disc over each rotor. Rotors keep their blades for the pose frames."""
    mat = blur_material()
    for o in objs:
        if o.name.startswith("lifter_rotor_"):
            mesh = bpy.data.meshes.new("lifter_blur")
            bm = bmesh.new()
            bmesh.ops.create_circle(bm, cap_ends=True, radius=0.175, segments=32)
            bm.to_mesh(mesh)
            bm.free()
            mesh.materials.append(mat)
            disc = bpy.data.objects.new(f"lifter_blur_{o.name[-2:]}", mesh)
            disc.location = (o.location.x, o.location.y, o.location.z + 0.02)
            bpy.context.scene.collection.objects.link(disc)


def unspin():
    for o in list(bpy.data.objects):
        if o.name.startswith("lifter_blur_"):
            bpy.data.objects.remove(o, do_unlink=True)


def read_glb(path):
    data = open(path, "rb").read()
    json_len = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20 : 20 + json_len])
    bin_len = struct.unpack_from("<I", data, 20 + json_len)[0]
    return doc, data[28 + json_len : 28 + json_len + bin_len]


def glb_array(doc, binary, index):
    acc = doc["accessors"][index]
    view = doc["bufferViews"][acc["bufferView"]]
    dtype = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[acc["componentType"]]
    width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[acc["type"]]
    offset = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return np.frombuffer(binary, dtype, acc["count"] * width, offset).reshape(acc["count"], width)


def glb_texture(doc, binary, index):
    view = doc["bufferViews"][doc["images"][index]["bufferView"]]
    path = os.path.join(OUT, "_carry_base.png")
    with open(path, "wb") as handle:
        handle.write(binary[view.get("byteOffset", 0) : view.get("byteOffset", 0) + view["byteLength"]])
    image = bpy.data.images.load(path)
    image.pack()
    return image


def carry_material(image):
    mat = bpy.data.materials.new("carry_mat")
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = image
    mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.7
    return mat


def node_matrix(node):
    t = Matrix.Translation(node.get("translation", (0, 0, 0)))
    x, y, z, w = node.get("rotation", (0, 0, 0, 1))
    return t @ Quaternion((w, x, y, z)).to_matrix().to_4x4()


def attach_harvester(alt):
    """Hang the accepted harvester GLB under the belly (preview only). The Blender importer cannot read it, so the
    meshes are rebuilt from the glTF buffers: positions, UVs and the base colour texture."""
    doc, binary = read_glb(os.path.abspath(HARVESTER_GLB))
    mat = carry_material(glb_texture(doc, binary, doc["textures"][doc["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]))
    lift = Vector((0.0, 0.0, alt - 0.66))
    for node in doc["nodes"]:
        if "mesh" not in node:
            continue
        prim = doc["meshes"][node["mesh"]]["primitives"][0]
        m = node_matrix(node)
        verts = [m @ Vector(p) for p in glb_array(doc, binary, prim["attributes"]["POSITION"])]
        verts = [Vector((v.x, -v.z, v.y)) + lift for v in verts]
        faces = glb_array(doc, binary, prim["indices"]).reshape(-1, 3).tolist()
        mesh = bpy.data.meshes.new("carry_" + node["name"])
        mesh.from_pydata(verts, [], faces)
        uvs = glb_array(doc, binary, prim["attributes"]["TEXCOORD_0"])
        layer = mesh.uv_layers.new(name="UVMap")
        for loop in mesh.loops:
            u, v = uvs[loop.vertex_index]
            layer.data[loop.index].uv = (float(u), 1.0 - float(v))
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mesh.materials.append(mat)
        obj = bpy.data.objects.new("carry_" + node["name"], mesh)
        bpy.context.scene.collection.objects.link(obj)


def clear_carry():
    for o in list(bpy.data.objects):
        if o.name.startswith("carry_"):
            bpy.data.objects.remove(o, do_unlink=True)


def frame(path, az, el, dist, z, w=400, h=300, samples=None):
    render(orbit(az, el, dist, (0, 0, z), fov=0.5), path, w, h, samples)


def shoot_team_share(objs):
    shares = team_share(objs)
    mean = sum(shares.values()) / len(shares)
    text = "TEAM share of visible surface (RTS camera 30 deg elevation, r=22), wear100:\n"
    text += "\n".join(f"  az {k:3d}: {v * 100:5.2f}%" for k, v in shares.items()) + f"\n  mean: {mean * 100:.2f}%\n"
    for wear, tag in ((60, "wear60"), (25, "wear25"), (0, "wreck")):
        clear_model()
        other = load_model(wear)
        s2 = team_share(other, (0, 90, 180, 270))
        text += f"  {tag}: az0 {s2[0] * 100:.2f}% mean4 {sum(s2.values()) / 4 * 100:.2f}%\n"
    clear_model()
    print(text)
    with open(os.path.join(OUT, "team_share.txt"), "w") as handle:
        handle.write(text)


def shoot_contact(objs):
    names = []
    views = {"front": (180, 10), "side": (90, 10), "rear": (0, 12), "three_quarter": (35, 28), "top": (0, 84)}
    for tag, (az, el) in views.items():
        frame(f"_c_{tag}.png", az, el, 3.4, 0.25, 400, 400)
        names.append(f"_c_{tag}.png")
    pose(objs, **FLIGHT)
    frame("_c_below.png", 20, -8, 3.6, 0.8, 400, 400)
    names.append("_c_below.png")
    pose(objs, **LANDED)
    tile_images(names, 3, "contact_sheet.png")
    for nme in names:
        os.remove(os.path.join(OUT, nme))


def shoot_poses(objs):
    steps = [("_p_landed.png", LANDED, (30, 24, 0.25)), ("_p_hooks_open.png", dict(LANDED, hook=-16), (30, 24, 0.25)),
             ("_p_hooks_closed.png", dict(LANDED, hook=14), (30, 24, 0.25)), ("_p_liftoff.png", dict(legs=30, hook=14, alt=0.22), (30, 20, 0.35))]
    for name, state, (az, el, z) in steps:
        pose(objs, **state)
        frame(name, az, el, 3.4, z)
    pose(objs, **FLIGHT)
    spin(objs)
    frame("_p_flight.png", 30, 20, 3.6, 0.6)
    unspin()
    pose(objs, legs=78, hook=14, alt=1.0)
    attach_harvester(1.0)
    frame("_p_carry.png", 30, 20, 5.0, 0.5)
    clear_carry()
    names = [s[0] for s in steps] + ["_p_flight.png", "_p_carry.png"]
    tile_images(names, 3, "pose_sheet.png")
    for nme in names:
        os.remove(os.path.join(OUT, nme))
    pose(objs, **LANDED)


def shoot_flight(objs):
    home(objs)
    pose(objs, **FLIGHT)
    spin(objs)
    render(orbit(30, 22, 3.8, (0, 0, 0.7)), "flight_hero.png", 960, 600, SAMPLES * 2)
    frame("flight_below.png", 20, -8, 3.6, 0.8, 960, 600, SAMPLES)
    rts("rts_flight.png", 22.0)
    rts("rts_far_flight.png", 48.0)
    unspin()
    pose(objs, **LANDED)


def shoot_wear():
    sheet = []
    for wear, tag in {100: "wear100", 60: "wear60", 25: "wear25", 0: "wreck"}.items():
        if ONLY is not None and "wear" not in ONLY and f"wear{wear}" not in ONLY:
            continue
        load_model(wear)
        rts(f"rts_{tag}.png", 22.0)
        rts(f"rts_far_{tag}.png", 48.0)
        frame(f"wear_{tag}.png", 25, 28, 3.3, 0.25, 480, 480)
        sheet.append(f"wear_{tag}.png")
        clear_model()
    if len(sheet) == 4:
        tile_images(sheet, 2, "wear_sheet.png")


def shoot_hp():
    material = paint.build_material(100, shaded=True, seat=SEAT)
    parts, _ = geo.build(True, 100)
    for part in parts:
        mesh = bpy.data.meshes.new(f"hp_{part.name}")
        part.bm.to_mesh(mesh)
        obj = bpy.data.objects.new(f"hp_{part.name}", mesh)
        mesh.materials.append(material)
        bpy.context.scene.collection.objects.link(obj)
    render(orbit(35, 24, 3.3, (0, 0, 0.25)), "hp_reference.png", 960, 600, SAMPLES * 2)
    clear_model()


def main():
    setup_scene()
    if any(want(k) for k in ("hero", "contact", "rts", "team", "flight", "poses")):
        objs = load_model(100)
        if want("team"):
            shoot_team_share(objs)
            objs = load_model(100)
        if want("hero"):
            render(orbit(35, 24, 3.3, (0, 0, 0.25)), "hero_3q.png", 960, 600, SAMPLES * 2)
            render(orbit(-28, 26, 3.3, (0, 0, 0.25)), "hero_rear.png", 960, 600, SAMPLES * 2)
        if want("contact"):
            shoot_contact(objs)
        if want("rts"):
            rts("rts.png", 22.0)
            rts("rts_far.png", 48.0)
            rts("rts_rot135.png", 22.0, 135)
        if want("flight"):
            shoot_flight(objs)
        if want("poses"):
            shoot_poses(objs)
        clear_model()
    if want("hp"):
        shoot_hp()
    if want("wear") or any(o.startswith("wear") for o in (ONLY or ())):
        shoot_wear()
    print("RENDER_DONE")


if __name__ == "__main__":
    main()


