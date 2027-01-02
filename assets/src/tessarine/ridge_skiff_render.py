"""Cycles preview renders of the ridge skiff (CPU, denoised, warm low sun, sand ground, seat tint through the TEAM mask).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python ridge_skiff_render.py -- <outdir> [samples] [only=name,...]
only picks from hero, contact, wear, pose, rts, far, azimuths (default all). Outputs in <outdir>:
  hero_3q, contact_sheet, wear_sheet, pose_sheet, rts (22 tiles, next to the Meridian scout buggy), rts_far (48 tiles),
  rts_azimuths and rts_far_azimuths (8 azimuths at 22 and 48 tiles), rts_far_outline (the same frame with the skiff filled black, the T1 to T6 far check).
The far step also prints FAR_CANVAS: the CIEDE2000 distance (chapter 11 section 3, at least 20) between the mean lit colour of the
skiff's canvas pixels at 48 tiles and the mean colour of the sand behind the same pixels.
The seat tint exists only in this preview material; the exported GLBs keep the neutral grey TEAM zone. The Meridian scout
buggy is imported from its committed GLB so the two houses can be compared at the same camera.
"""

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
for path in (HERE, os.path.join(HERE, "..", "meridian")):
    sys.path.insert(0, path)
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = os.path.abspath(args[0]) if args else "/tmp/ridge_skiff_renders"
SAMPLES = int(args[1]) if len(args) > 1 else 96
ONLY = set(args[2].split("=")[1].split(",")) if len(args) > 2 and args[2].startswith("only=") else None
os.makedirs(OUT, exist_ok=True)

from harvester_paint import lin
import ridge_skiff_colour as colour

SEAT = "3F9BFF"
MAPS = os.path.join(HERE, "ridge_skiff_maps")
BUGGY_GLB = os.path.join(REPO, "public", "models", "meridian", "units", "scout-buggy.glb")
RTS_ELEV, RTS_FOV, TILE_M = math.radians(30), 0.8, 3.5
STATES = {100: "wear100", 60: "wear60", 25: "wear25", 0: "wreck"}
HERO_SIZE, TILE, POSE_TILE = (1200, 750), 450, (600, 450)
SAIL_TRIM_DEGREES, RECOIL, FLASH_LENGTH = 12.0, 0.08, 0.16
TARGET = (0.0, 0.0, 0.24)
FAR_DISTANCE, FAR_AZIMUTH, FAR_TARGET = 48.0, 135.0, (0.0, 0.0, 0.2)
AZIMUTH_SHEET = tuple(range(0, 360, 45))
FAR_CANVAS_LUMINANCE = 0.33
MIN_FAR_DELTA = 20.0


def sky_world():
    world = bpy.data.worlds.new("preview_sky")
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    nodes.clear()
    sky = nodes.new("ShaderNodeTexSky")
    sky.sky_type = "MULTIPLE_SCATTERING"
    sky.sun_disc = False
    sky.sun_elevation, sky.sun_rotation = math.radians(22), math.radians(210)
    sky.aerosol_density = 2.2
    bg, out, warm = nodes.new("ShaderNodeBackground"), nodes.new("ShaderNodeOutputWorld"), nodes.new("ShaderNodeMix")
    bg.inputs["Strength"].default_value = 0.34
    warm.data_type = "RGBA"
    warm.inputs[0].default_value = 0.55
    warm.inputs[7].default_value = (0.62, 0.50, 0.38, 1.0)
    links.new(sky.outputs["Color"], warm.inputs[6])
    links.new(warm.outputs[2], bg.inputs["Color"])
    links.new(bg.outputs["Background"], out.inputs["Surface"])
    return world


def add_sun(name, energy, colour, rotation):
    light = bpy.data.lights.new(name, "SUN")
    light.energy, light.color = energy, colour
    light.angle = math.radians(1.2)
    obj = bpy.data.objects.new(name, light)
    obj.rotation_euler = rotation
    bpy.context.scene.collection.objects.link(obj)


def setup_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    scene = bpy.context.scene
    scene.unit_settings.system, scene.unit_settings.scale_length = "METRIC", TILE_M
    scene.render.engine = "CYCLES"
    scene.render.threads_mode, scene.render.threads = "FIXED", 6
    cycles = scene.cycles
    cycles.device, cycles.samples, cycles.use_denoising, cycles.seed, cycles.max_bounces = "CPU", SAMPLES, True, 3, 6
    cycles.use_animated_seed = False
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = -0.6
    scene.render.image_settings.file_format = "PNG"
    scene.world = sky_world()
    add_sun("key_sun", 4.4, (1.0, 0.78, 0.52), (math.radians(67), 0, math.radians(-34)))
    add_sun("fill_sun", 0.5, (1.0, 0.93, 0.84), (math.radians(40), 0, math.radians(140)))
    ground()


def sand_material():
    mat = bpy.data.materials.new("sand")
    mat.use_nodes = True
    t = mat.node_tree
    bsdf = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    coord, nz, grain, wave = (t.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeTexNoise", "ShaderNodeTexNoise", "ShaderNodeTexWave"))
    nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value = 3.0, 6.0
    grain.inputs["Scale"].default_value, grain.inputs["Detail"].default_value = 700.0, 2.0
    wave.inputs["Scale"].default_value, wave.inputs["Distortion"].default_value, wave.inputs["Detail"].default_value = 5.5, 6.0, 2.0
    ramp, add, bump, mul = (t.nodes.new(k) for k in ("ShaderNodeValToRGB", "ShaderNodeMath", "ShaderNodeBump", "ShaderNodeMath"))
    ramp.color_ramp.elements[0].color = (*lin("9A7A50"), 1)
    ramp.color_ramp.elements[1].color = (*lin("C2A070"), 1)
    add.operation, mul.operation = "ADD", "MULTIPLY_ADD"
    mul.inputs[1].default_value, mul.inputs[2].default_value = 0.5, 0.0
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.5, 0.02
    link = t.links.new
    for node in (nz, grain, wave):
        link(coord.outputs["Object"], node.inputs["Vector"])
    link(nz.outputs["Fac"], ramp.inputs["Fac"])
    link(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    link(grain.outputs["Fac"], add.inputs[0])
    link(wave.outputs["Fac"], mul.inputs[0])
    link(mul.outputs[0], add.inputs[1])
    link(add.outputs[0], bump.inputs["Height"])
    link(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.95
    return mat


def ground():
    mesh = bpy.data.meshes.new("ground")
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=2, y_segments=2, size=120.0)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(sand_material())
    bpy.context.scene.collection.objects.link(bpy.data.objects.new("ground", mesh))


def preview_material(base, normal, orm, name, tint=True):
    """The game material as a preview: base, normal and ORM images, and the seat colour through vertex colour R."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    n, link = t.nodes.new, t.links.new
    out, bsdf = n("ShaderNodeOutputMaterial"), n("ShaderNodeBsdfPrincipled")
    link(bsdf.outputs["BSDF"], out.inputs["Surface"])
    nodes = {}
    for key, image, is_colour in (("base", base, True), ("normal", normal, False), ("orm", orm, False)):
        node = nodes[key] = n("ShaderNodeTexImage")
        node.image = image
        image.colorspace_settings.name = "sRGB" if is_colour else "Non-Color"
    nmap, sep = n("ShaderNodeNormalMap"), n("ShaderNodeSeparateColor")
    link(nodes["normal"].outputs["Color"], nmap.inputs["Color"])
    link(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    link(nodes["orm"].outputs["Color"], sep.inputs["Color"])
    link(sep.outputs["Green"], bsdf.inputs["Roughness"])
    link(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    colour = nodes["base"].outputs["Color"]
    link(seat_tinted(t, colour) if tint else colour, bsdf.inputs["Base Color"])
    return mat


def seat_tinted(tree, base_colour):
    n, link = tree.nodes.new, tree.links.new
    vertex = n("ShaderNodeVertexColor")
    vertex.layer_name = "Color"
    split, bw, div, seat, final = n("ShaderNodeSeparateColor"), n("ShaderNodeRGBToBW"), n("ShaderNodeMath"), n("ShaderNodeMix"), n("ShaderNodeMix")
    link(vertex.outputs["Color"], split.inputs["Color"])
    link(base_colour, bw.inputs["Color"])
    div.operation = "DIVIDE"
    link(bw.outputs["Val"], div.inputs[0])
    div.inputs[1].default_value = 0.6
    seat.data_type, seat.blend_type = "RGBA", "MULTIPLY"
    seat.inputs[0].default_value = 1.0
    seat.inputs[6].default_value = (*lin(SEAT), 1.0)
    link(div.outputs[0], seat.inputs[7])
    final.data_type = "RGBA"
    link(split.outputs["Red"], final.inputs[0])
    link(base_colour, final.inputs[6])
    link(seat.outputs[2], final.inputs[7])
    return final.outputs[2]


def load_image(path, name):
    image = bpy.data.images.load(path, check_existing=False)
    image.name = name
    return image


def load_skiff(wear):
    ns = {"__file__": os.path.join(HERE, "ridge_skiff.py"), "WEAR": wear, "BUILD": False}
    exec(open(ns["__file__"]).read(), ns)
    objs = ns["build"](wear)
    tag = f"wear{wear}"
    images = [load_image(os.path.join(MAPS, f"{tag}_{k}.png"), f"skiff_{tag}_{k}") for k in ("base", "normal", "orm")]
    mat = preview_material(*images, f"skiff_preview_{tag}")
    for obj in objs:
        obj.data.materials.clear()
        obj.data.materials.append(mat)
    return objs


def skiff_objects():
    return [o for o in bpy.data.objects if o.name.startswith(("ridge_skiff_", "anchor_", "smoke_"))]


def clear_skiff():
    for obj in skiff_objects() + [o for o in bpy.data.objects if o.name.startswith("flash")]:
        bpy.data.objects.remove(obj, do_unlink=True)


def load_buggy(offset):
    """The Meridian scout buggy from its committed GLB, moved to `offset` (it faces +Y like the skiff). Import it before any
    skiff material exists: the importer cannot reuse the skiff's glTF Material Output group."""
    before = set(bpy.data.objects)
    scene = bpy.context.scene
    scene.unit_settings.scale_length = 1.0
    bpy.ops.import_scene.gltf(filepath=BUGGY_GLB)
    scene.unit_settings.scale_length = TILE_M
    fresh = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in fresh if o.parent is None]
    tex = {}
    for obj in fresh:
        for slot in obj.material_slots:
            for node in slot.material.node_tree.nodes:
                if node.type == "TEX_IMAGE":
                    tex[node.image.name] = node.image
    images = list(tex.values())
    base = next(i for i in images if i.colorspace_settings.name == "sRGB")
    others = [i for i in images if i is not base]
    normal = next(i for i in others if is_normal_map(i))
    orm = next(i for i in others if i is not normal)
    mat = preview_material(base, normal, orm, "buggy_preview")
    for obj in fresh:
        if obj.type == "MESH":
            obj.data.materials.clear()
            obj.data.materials.append(mat)
    for root in roots:
        root.location = root.location + Vector(offset)
    for obj in fresh:
        obj.name = f"buggy_{obj.name}"
    return fresh


def is_normal_map(image):
    pixels = np.empty(image.size[0] * image.size[1] * 4, np.float32)
    image.pixels.foreach_get(pixels)
    blue = pixels.reshape(-1, 4)[:, 2]
    return float(blue.mean()) > 0.7


def camera(name, location, target, fov):
    data = bpy.data.cameras.new(name)
    data.sensor_fit, data.angle_y, data.clip_end = "VERTICAL", fov, 400
    obj = bpy.data.objects.new(name, data)
    obj.location = location
    obj.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(obj)
    return obj


def render(cam, path, width, height, samples=None):
    scene = bpy.context.scene
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = width, height, 100
    scene.cycles.samples = samples or SAMPLES
    scene.render.filepath = os.path.join(OUT, path)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)
    print("RENDERED", path)


def orbit(azimuth, elevation, distance, target=TARGET, fov=0.5):
    a, e = math.radians(azimuth), math.radians(elevation)
    offset = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * distance
    return camera("cam", Vector(target) + offset, target, fov)


def rts(path, distance, azimuth=0.0, width=480, height=300, target=(0.0, 0.0, 0.2)):
    crop_fov = 2 * math.atan(math.tan(RTS_FOV / 2) * height / 1080)
    a = math.radians(azimuth)
    offset = Vector((math.sin(a) * math.cos(RTS_ELEV), -math.cos(a) * math.cos(RTS_ELEV), math.sin(RTS_ELEV))) * distance
    render(camera("cam", Vector(target) + offset, target, crop_fov), path, width, height, max(48, SAMPLES // 2))


def tile_images(paths, cols, out):
    tiles = []
    for p in paths:
        image = bpy.data.images.load(os.path.join(OUT, p))
        w, h = image.size
        buf = np.empty(w * h * 4, np.float32)
        image.pixels.foreach_get(buf)
        tiles.append(buf.reshape(h, w, 4))
        bpy.data.images.remove(image)
    rows = [np.concatenate(tiles[i : i + cols], axis=1) for i in range(0, len(tiles), cols)]
    sheet = np.concatenate(rows[::-1], axis=0)
    image = bpy.data.images.new("sheet", sheet.shape[1], sheet.shape[0], alpha=True)
    image.pixels.foreach_set(sheet.ravel())
    image.filepath_raw = os.path.join(OUT, out)
    image.file_format = "PNG"
    image.save()
    for p in paths:
        os.remove(os.path.join(OUT, p))


def want(name):
    return ONLY is None or name in ONLY


def add_flash(tip, direction):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.042, radius2=0.004, depth=FLASH_LENGTH, matrix=Matrix.Rotation(math.radians(-90), 4, "X"))
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.04, matrix=Matrix.Translation((0, -0.03, 0)))
    mesh = bpy.data.meshes.new("flash")
    bm.to_mesh(mesh)
    bm.free()
    mat = bpy.data.materials.new("flash_mat")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    emission, out = t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeOutputMaterial")
    emission.inputs["Color"].default_value, emission.inputs["Strength"].default_value = (1.0, 0.92, 0.62, 1), 12.0
    t.links.new(emission.outputs["Emission"], out.inputs["Surface"])
    mesh.materials.append(mat)
    obj = bpy.data.objects.new("flash", mesh)
    obj.location = tip + direction * FLASH_LENGTH / 2
    obj.rotation_mode, obj.rotation_quaternion = "QUATERNION", Vector((0, 1, 0)).rotation_difference(direction)
    bpy.context.scene.collection.objects.link(obj)


def pose(sail_degrees=0.0, fired=False):
    """Beats as node transforms: the sail turns about the mast foot, the barrel slides back along its local -Y."""
    sail, barrel = bpy.data.objects["ridge_skiff_sail"], bpy.data.objects["ridge_skiff_barrel"]
    for obj in (sail, barrel):
        if "rest_matrix" not in obj:
            obj["rest_matrix"] = [list(row) for row in obj.matrix_local]
    rest_sail, rest_barrel = Matrix(sail["rest_matrix"]), Matrix(barrel["rest_matrix"])
    sail.matrix_local = rest_sail @ Matrix.Rotation(math.radians(sail_degrees), 4, "Z")
    barrel.matrix_local = rest_barrel @ Matrix.Translation((0, -RECOIL if fired else 0.0, 0))
    for obj in [o for o in bpy.data.objects if o.name.startswith("flash")]:
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.context.view_layer.update()
    if fired:
        muzzle = bpy.data.objects["anchor_muzzle"].matrix_world
        add_flash(muzzle.translation, muzzle.to_quaternion() @ Vector((0, 1, 0)))


def render_hero():
    render(orbit(40, 24, 2.3), "hero_3q.png", *HERO_SIZE, SAMPLES * 2)


def render_contact():
    names = []
    for tag, (az, el) in {"rear": (0, 14), "three_quarter": (145, 28), "front": (180, 12), "side": (90, 12)}.items():
        render(orbit(az, el, 2.3), f"_c_{tag}.png", TILE, TILE)
        names.append(f"_c_{tag}.png")
    tile_images(names, 2, "contact_sheet.png")


def render_pose():
    names = []
    for label, (degrees, fired) in {"rest": (0.0, False), "trim_in": (-SAIL_TRIM_DEGREES, False), "trim_out": (SAIL_TRIM_DEGREES, False), "fired": (0.0, True)}.items():
        pose(degrees, fired)
        render(orbit(60 if label != "fired" else 150, 30, 2.0, fov=0.5), f"_p_{label}.png", *POSE_TILE)
        names.append(f"_p_{label}.png")
    pose()
    tile_images(names, 2, "pose_sheet.png")


def show(objects, visible):
    for obj in objects:
        obj.hide_render = not visible


def render_rts_pair(buggy):
    show(buggy, True)
    for name, distance in (("rts.png", 22.0), ("rts_far.png", 48.0)):
        rts(name, distance, 135.0, 480, 300, target=(-0.75, 0.0, 0.2))
    outline = flat_material("outline_black", (0.0, 0.0, 0.0))
    with skiff_material(outline):
        rts("rts_far_outline.png", FAR_DISTANCE, 135.0, 480, 300, target=(-0.75, 0.0, 0.2))
    show(buggy, False)


def render_rts_azimuths(buggy):
    show(buggy, True)
    for label, distance in (("rts_azimuths.png", 22.0), ("rts_far_azimuths.png", 48.0)):
        names = [f"az{azimuth}.png" for azimuth in AZIMUTH_SHEET]
        for name, azimuth in zip(names, AZIMUTH_SHEET):
            rts(name, distance, float(azimuth), 300, 200, target=(-0.75, 0.0, 0.2))
        tile_images(names, 4, label)
    show(buggy, False)


def flat_material(name, colour_rgb):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    emission, out = t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeOutputMaterial")
    emission.inputs["Color"].default_value = (*colour_rgb, 1.0)
    t.links.new(emission.outputs["Emission"], out.inputs["Surface"])
    return mat


def canvas_mask_material(base):
    """White on the light non-TEAM skin (base map luminance over FAR_CANVAS_LUMINANCE, vertex R under one half), black elsewhere."""
    mat = bpy.data.materials.new("canvas_mask")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    n, link = t.nodes.new, t.links.new
    tex, bw, light, vertex, split, skin, product = n("ShaderNodeTexImage"), n("ShaderNodeRGBToBW"), n("ShaderNodeMath"), n("ShaderNodeVertexColor"), n("ShaderNodeSeparateColor"), n("ShaderNodeMath"), n("ShaderNodeMath")
    emission, out = n("ShaderNodeEmission"), n("ShaderNodeOutputMaterial")
    tex.image, vertex.layer_name = base, "Color"
    light.operation, skin.operation, product.operation = "GREATER_THAN", "LESS_THAN", "MULTIPLY"
    light.inputs[1].default_value, skin.inputs[1].default_value = FAR_CANVAS_LUMINANCE, 0.5
    link(tex.outputs["Color"], bw.inputs["Color"])
    link(bw.outputs["Val"], light.inputs[0])
    link(vertex.outputs["Color"], split.inputs["Color"])
    link(split.outputs["Red"], skin.inputs[0])
    link(light.outputs[0], product.inputs[0])
    link(skin.outputs[0], product.inputs[1])
    link(product.outputs[0], emission.inputs["Color"])
    link(emission.outputs["Emission"], out.inputs["Surface"])
    return mat


class skiff_material:
    """Context manager: every skiff mesh shows `material`, and its own materials come back on exit."""

    def __init__(self, material):
        self.material, self.saved = material, {}

    def __enter__(self):
        for obj in skiff_objects():
            if obj.type == "MESH":
                self.saved[obj] = list(obj.data.materials)
                obj.data.materials.clear()
                obj.data.materials.append(self.material)

    def __exit__(self, *exc):
        for obj, materials in self.saved.items():
            obj.data.materials.clear()
            for mat in materials:
                obj.data.materials.append(mat)


def read_pixels(path):
    """(height, width, 4) array of the stored PNG values, without colour management."""
    image = bpy.data.images.load(os.path.join(OUT, path), check_existing=False)
    image.colorspace_settings.name = "Non-Color"
    w, h = image.size
    buf = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(buf)
    bpy.data.images.remove(image)
    os.remove(os.path.join(OUT, path))
    return buf.reshape(h, w, 4)


def far_frame(name, transparent=False):
    scene = bpy.context.scene
    ground_obj = bpy.data.objects["ground"]
    scene.render.film_transparent, ground_obj.hide_render = transparent, transparent
    rts(name, FAR_DISTANCE, FAR_AZIMUTH, 480, 300, target=FAR_TARGET)
    scene.render.film_transparent, ground_obj.hide_render = False, False
    return read_pixels(name)


def render_far_canvas(buggy):
    """Mean lit colour of the canvas pixels against the mean sand colour behind the same pixels at 48 tiles."""
    show(buggy, False)
    lit = far_frame("_far_lit.png")
    with skiff_material(canvas_mask_material(bpy.data.images["skiff_wear100_base"])):
        mask = far_frame("_far_mask.png", transparent=True)
    objects = skiff_objects()
    show(objects, False)
    sand = far_frame("_far_sand.png")
    show(objects, True)
    canvas = (mask[..., 3] > 0.99) & (mask[..., 0] > 0.5)
    canvas_mean, sand_mean = lit[canvas][:, :3].mean(axis=0), sand[canvas][:, :3].mean(axis=0)
    delta = colour.delta_e(colour.to_lab(tuple(canvas_mean)), colour.to_lab(tuple(sand_mean)))
    print(f"FAR_CANVAS pixels={int(canvas.sum())} canvas={np.round(canvas_mean, 3)} sand={np.round(sand_mean, 3)} CIEDE2000={delta:.2f}")
    if delta < MIN_FAR_DELTA:
        raise SystemExit(f"FAR_CANVAS_FAILED {delta:.2f} under {MIN_FAR_DELTA}")


def render_wear_states():
    names = []
    for wear, tag in STATES.items():
        load_skiff(wear)
        render(orbit(150, 26, 2.3), f"_w_{tag}.png", TILE, TILE)
        names.append(f"_w_{tag}.png")
        clear_skiff()
    tile_images(names, 2, "wear_sheet.png")


def main():
    setup_scene()
    buggy = load_buggy((-1.5, 0.0, 0.0))
    show(buggy, False)
    load_skiff(100)
    for name, step in (("hero", render_hero), ("contact", render_contact), ("pose", render_pose)):
        if want(name):
            step()
    if want("rts"):
        render_rts_pair(buggy)
    if want("far"):
        render_far_canvas(buggy)
    if want("azimuths"):
        render_rts_azimuths(buggy)
    clear_skiff()
    if want("wear"):
        render_wear_states()
    print("RENDER_DONE")


if __name__ == "__main__":
    main()
