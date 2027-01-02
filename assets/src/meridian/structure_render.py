"""Preview-render helpers shared by the structure render scripts (Blender; the studio is slab_works_render's).

The model load and clear, and the shipped neighbours (imported as they ship) at the RTS camera for scale. The references are imported
before any model is built: the glTF importer and the exporter share the glTF Material Output group.
"""

import math
import os

import bpy
from mathutils import Vector

import slab_works_render as studio

HIDDEN_PREFIXES = ("smoke_", "anchor_", "hp_")


def load_model(entry, maps, wear):
    namespace = {"__file__": entry, "WEAR": wear, "BUILD": False}
    exec(open(entry).read(), namespace)
    objs = namespace["build"](wear)
    material = studio.preview_material(f"wear{wear}", maps=maps)
    for obj in objs:
        obj.data.materials.clear()
        obj.data.materials.append(material)
    return objs


def clear_model(prefix):
    for obj in list(bpy.data.objects):
        if obj.name.startswith((prefix, *HIDDEN_PREFIXES)):
            bpy.data.objects.remove(obj, do_unlink=True)


def model_objs(prefix):
    return [obj for obj in bpy.data.objects if obj.name.startswith(prefix) and obj.type == "MESH"]


def neutral_vertex_colours(obj):
    """The importer multiplies COLOR_0 (R TEAM, G wear) into the base colour, which tints the reference green; set it to white."""
    if obj.type != "MESH":
        return
    for attribute in obj.data.color_attributes:
        attribute.data.foreach_set("color", [1.0] * (4 * len(attribute.data)))


def show_references(visible):
    for obj in bpy.data.objects:
        if obj.name.startswith("ref_"):
            obj.hide_render = not visible


def import_references(models, references):
    """Import {tag: (path under models, offset, yaw)} hidden until the RTS view."""
    units = bpy.context.scene.unit_settings
    tile_scale, units.scale_length = units.scale_length, 1.0
    for tag, (path, at, yaw) in references.items():
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.abspath(os.path.join(models, path)))
        for obj in set(bpy.data.objects) - before:
            obj.name = f"{tag}_{obj.name}"
            neutral_vertex_colours(obj)
            if obj.parent is None:
                obj.location = Vector(obj.location) + Vector(at)
                obj.rotation_euler.z += yaw
    units.scale_length = tile_scale
    show_references(False)


def render_rts_with_references(size, target):
    show_references(True)
    width, height = size
    for name, distance in (("rts.png", 22.0), ("rts_far.png", 48.0)):
        fov = 2 * math.atan(math.tan(studio.RTS_FOV / 2) * height / 1080)
        eye = Vector(target) + studio.view_offset(0.0, math.degrees(studio.RTS_ELEV), distance)
        studio.render(studio.camera("cam", eye, target, fov), name, width, height, max(48, studio.SAMPLES // 2))
    show_references(False)
