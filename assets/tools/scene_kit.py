"""Shared helpers for the headless Blender art pipeline. Import from scripts run by blender -b."""

import math
import os
import runpy
import sys

import bpy
from mathutils import Vector

# docs/art-bible/00-scale-and-zones.md 1.2: tris (target, hard max); env (length, width, height) in tiles
SIZE_CLASSES = {
    "infantry": {"m_per_tile": 2.0, "tris": (600, 1000), "env": ((0.45, 0.60), (0.35, 0.45), (0.85, 0.95))},
    "light-vehicle": {"m_per_tile": 3.5, "tris": (1000, 1500), "env": ((1.0, 1.1), (0.65, 0.75), (0.50, 0.60))},
    "heavy-vehicle": {"m_per_tile": 5.0, "tris": (1300, 1500), "env": ((1.6, 1.9), (0.9, 1.1), (0.65, 0.90))},
    "flier": {"m_per_tile": 6.0, "tris": (1300, 1500), "env": ((1.3, 1.5), (1.7, 1.9), (0.40, 0.55))},
    "wyrm": {"m_per_tile": 5.0, "tris": (1300, 1500), "env": ((3.0, 3.0), (1.2, 1.2), (0.9, 0.9))},
    "structure-small": {"m_per_tile": 6.0, "tris": (1000, 1500), "env": ((1.0, 1.0), (1.0, 1.0), (0.9, 1.5))},
    "prop-1x1": {"m_per_tile": 6.0, "tris": (600, 1000), "env": ((0.95, 1.0), (0.95, 1.0), (1.0, 1.2))},
    "structure-medium": {"m_per_tile": 6.0, "tris": (3000, 3500), "env": None},
    "structure-large": {"m_per_tile": 6.0, "tris": (4500, 5000), "env": ((3.0, 3.0), (3.0, 3.0), (1.2, 1.9))},
}
TILE_METRES = float(
    os.environ.get("SANDSWORN_TILE_METRES")
    or SIZE_CLASSES.get(os.environ.get("SANDSWORN_SIZE_CLASS", ""), {"m_per_tile": 2.0})["m_per_tile"]
)
FIGURE_HEIGHT_M = 1.8
KIT_COLLECTION = "KIT"
RTS_ELEVATION = math.pi / 2 - math.pi / 3
RTS_DISTANCE = 22.0
RTS_FAR_DISTANCE = 48.0
RTS_FOV = 0.8
RTS_PX_PER_TILE_1080 = 1080 / (2 * RTS_DISTANCE * math.tan(RTS_FOV / 2))


def script_args():
    argv = sys.argv
    return argv[argv.index("--") + 1 :] if "--" in argv else []


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for item in list(block):
            block.remove(item)


def set_tile_units(scene=None):
    scene = scene or bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = TILE_METRES
    scene.unit_settings.length_unit = "METERS"


def load_model(path):
    """Load a .blend (appending all objects) or run a model-building .py script."""
    path = os.path.abspath(path)
    set_tile_units()
    if path.endswith(".blend"):
        with bpy.data.libraries.load(path) as (src, dst):
            dst.objects = list(src.objects)
        for obj in dst.objects:
            if obj is not None and obj.type in {"MESH", "CURVE", "EMPTY", "SURFACE", "FONT"}:
                bpy.context.scene.collection.objects.link(obj)
    else:
        sys.path.insert(0, os.path.dirname(path))
        runpy.run_path(path, run_name="__model__")
    bpy.context.view_layer.update()


def _kit_collection():
    coll = bpy.data.collections.get(KIT_COLLECTION)
    if coll is None:
        coll = bpy.data.collections.new(KIT_COLLECTION)
        bpy.context.scene.collection.children.link(coll)
    return coll


def _link_kit(obj):
    for coll in list(obj.users_collection):
        coll.objects.unlink(obj)
    _kit_collection().objects.link(obj)
    return obj


def kit_objects():
    coll = bpy.data.collections.get(KIT_COLLECTION)
    return set(coll.all_objects) if coll else set()


def model_meshes():
    kit = kit_objects()
    return [o for o in bpy.context.scene.objects if o.type == "MESH" and o not in kit]


def model_bounds():
    """World-space (min, max) corners of the evaluated model meshes, in tiles."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    lo = Vector((math.inf,) * 3)
    hi = Vector((-math.inf,) * 3)
    for obj in model_meshes():
        for corner in obj.evaluated_get(depsgraph).bound_box:
            world = obj.matrix_world @ Vector(corner)
            lo = Vector(map(min, lo, world))
            hi = Vector(map(max, hi, world))
    if lo.x == math.inf:
        return Vector((-0.5, -0.5, 0)), Vector((0.5, 0.5, 1))
    return lo, hi


def _flat_material(name, colour, roughness=0.9):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*colour, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def add_ground(size=600.0, colour=(0.5, 0.37, 0.22)):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, 0))
    ground = bpy.context.object
    ground.name = "kit_ground"
    ground.data.materials.append(_flat_material("kit_sand", colour))
    return _link_kit(ground)


def add_reference_figure(location):
    """Low-poly 1.8 m person, sized in tiles via TILE_METRES, standing at location."""
    height = FIGURE_HEIGHT_M / TILE_METRES
    mat = _flat_material("kit_figure", (0.15, 0.35, 0.7))
    parts = []
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=12, radius=height * 0.1, depth=height * 0.78, location=(0, 0, height * 0.39)
    )
    parts.append(bpy.context.object)
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=12, ring_count=8, radius=height * 0.11, location=(0, 0, height * 0.89)
    )
    parts.append(bpy.context.object)
    for part in parts:
        part.data.materials.append(mat)
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    figure = bpy.context.object
    figure.name = "kit_figure"
    figure.location = location
    return _link_kit(figure)


def _add_sun(name, energy, colour, elevation, azimuth):
    data = bpy.data.lights.new(name, "SUN")
    data.energy = energy
    data.color = colour
    data.angle = math.radians(5)
    obj = bpy.data.objects.new(name, data)
    obj.rotation_euler = (math.pi / 2 - elevation, 0, azimuth)
    _kit_collection().objects.link(obj)
    return obj


def add_lighting():
    """Three-point rig plus a warm low-sun key. Azimuths are about +Z, camera sits at -Y."""
    _add_sun("kit_key", 1.6, (1.0, 0.97, 0.9), math.radians(50), math.radians(-40))
    _add_sun("kit_fill", 0.5, (0.75, 0.85, 1.0), math.radians(30), math.radians(60))
    _add_sun("kit_rim", 0.9, (1.0, 1.0, 1.0), math.radians(35), math.radians(180))
    _add_sun("kit_low_sun", 2.2, (1.0, 0.62, 0.32), math.radians(14), math.radians(-120))
    world = bpy.data.worlds.new("kit_world")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.62, 0.7, 0.8, 1)
    bg.inputs["Strength"].default_value = 0.4
    bpy.context.scene.world = world


def setup_kit(figure=True):
    """Ground, lighting and (optionally) the reference figure beside the model."""
    add_ground()
    add_lighting()
    lo, hi = model_bounds()
    if figure:
        add_reference_figure((hi.x + 0.45, 0, 0))
    return lo, hi


def add_camera(name, location, target, fov=None, ortho_scale=None):
    data = bpy.data.cameras.new(name)
    data.sensor_fit = "VERTICAL"
    if ortho_scale:
        data.type = "ORTHO"
        data.ortho_scale = ortho_scale
    else:
        data.angle_y = fov or 0.6
    data.clip_end = 500
    obj = bpy.data.objects.new(name, data)
    obj.location = location
    direction = Vector(target) - Vector(location)
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    _kit_collection().objects.link(obj)
    return obj


def configure_render(engine, width, height, samples=24):
    scene = bpy.context.scene
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"
    if engine == "CYCLES":
        scene.render.engine = "CYCLES"
        cycles = scene.cycles
        cycles.device = "CPU"
        cycles.samples = samples
        cycles.seed = 0
        cycles.use_animated_seed = False
        cycles.use_denoising = False
        scene.render.threads_mode = "AUTO"
    else:
        scene.render.engine = "BLENDER_EEVEE"
        scene.eevee.taa_render_samples = samples


def render_to(camera, path):
    scene = bpy.context.scene
    scene.camera = camera
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
