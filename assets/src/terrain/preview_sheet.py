"""Contact sheet of every ground material side by side (4 by 4 tiles each) with hex swatches: the palette hexes and the measured mean.

Flat emission quads under an orthographic camera with the Standard view transform, so every pixel is the texel or the swatch hex
unchanged; one canvas unit is one pixel. Glint is shown as the four stage composites over sand (glint_world), not the raw albedo.
"""

import os
from typing import NamedTuple

import bpy
import numpy as np

import chasm_palette
import chasm_render
import chasm_scene as scene_kit
import palette
import pngio
import preview_glint
import preview_level as level
from glint_render import stage_panel

CELL = 256
GUTTER = 28
TITLE_HEIGHT = 34
SWATCH = (58, 34)
SWATCH_STRIDE = 64
CAPTION_HEIGHT = 40
ROW_HEIGHT = TITLE_HEIGHT + CELL + 12 + SWATCH[1] + CAPTION_HEIGHT + GUTTER
COLUMNS = 7
BACKGROUND = "26221E"
TEXT_COLOUR = "E8DEC8"
TEXTURE_ROLES = ("base", "shade", "high", "mean")
GLINT_ROLES = ("stage hex", "mean with sand")
GLINT_PANEL_TILES = 4


def hex_of(rgb):
    return "".join(f"{int(value):02X}" for value in rgb)


def mean_hex(pixels):
    return hex_of(np.floor(pixels[..., :3].reshape(-1, 3).mean(axis=0) + 0.5))


def emission_material(name, colour=None, image=None, repeat=1.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    emission = nodes.new("ShaderNodeEmission")
    if image:
        texture = nodes.new("ShaderNodeTexImage")
        texture.image, texture.interpolation, texture.extension = image, "Linear", "REPEAT"
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (repeat, repeat, 1.0)
        links.new(nodes.new("ShaderNodeTexCoord").outputs["UV"], mapping.inputs["Vector"])
        links.new(mapping.outputs["Vector"], texture.inputs["Vector"])
        links.new(texture.outputs["Color"], emission.inputs["Color"])
    else:
        emission.inputs["Color"].default_value = (*palette.hex_to_linear(colour), 1.0)
    links.new(emission.outputs["Emission"], nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
    return material


def add_quad(x, y, width, height, material, depth=0.0):
    """Quad with its top-left corner at (x, y) in canvas pixels, y growing downwards on the sheet."""
    mesh = bpy.data.meshes.new("quad")
    corners = [(x, -y - height, depth), (x + width, -y - height, depth), (x + width, -y, depth), (x, -y, depth)]
    mesh.from_pydata(corners, [], [(0, 1, 2, 3)])
    mesh.uv_layers.new(name="UV").data.foreach_set("uv", [0, 0, 1, 0, 1, 1, 0, 1])
    mesh.materials.append(material)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new("quad", mesh))


def add_text(text, x, y, size, material):
    curve = bpy.data.curves.new(text, "FONT")
    curve.body, curve.size, curve.align_x = text, size, "CENTER"
    label = bpy.data.objects.new(text, curve)
    label.location = (x, -y, 0.5)
    label.data.materials.append(material)
    bpy.context.scene.collection.objects.link(label)


class Cell(NamedTuple):
    title: str
    path: str
    repeat: float
    swatches: list
    roles: tuple


def texture_cells(texdir, work):
    """One cell per texture, in sheet order; the last swatch of each is the measured mean."""
    cells = []
    for name, codes in {**palette.PALETTES, **chasm_palette.PALETTES}.items():
        pixels = pngio.read_png(os.path.join(texdir, f"{name}.png"))
        repeat = 2.0 if name == "slab" else 1.0
        cells.append(Cell(name, os.path.join(texdir, f"{name}.png"), repeat, [*codes, mean_hex(pixels)], TEXTURE_ROLES))
    textures = preview_glint.load_glint_set()
    for stage in palette.STAGES:
        panel = stage_panel(textures, stage)[: GLINT_PANEL_TILES * 128, : GLINT_PANEL_TILES * 128]
        path = os.path.join(work, f"glint-{stage}.png")
        pngio.write_png(path, panel)
        cells.append(Cell(f"glint-{stage}", path, 1.0, [palette.STAGE_TINTS[stage], mean_hex(panel)], GLINT_ROLES))
    return cells


def draw_swatches(x, y, cell, material):
    for index, (role, code) in enumerate(zip(cell.roles, cell.swatches, strict=True)):
        left = x + index * SWATCH_STRIDE
        add_quad(left, y, *SWATCH, emission_material(f"swatch-{code}", code))
        add_text(f"#{code}", left + SWATCH[0] / 2, y + SWATCH[1] + 16, 12, material)
        add_text(role, left + SWATCH[0] / 2, y + SWATCH[1] + 32, 9, material)


def draw_cell(index, cell, material):
    column, row = index % COLUMNS, index // COLUMNS
    x = GUTTER + column * (CELL + GUTTER)
    y = GUTTER + row * ROW_HEIGHT
    image = bpy.data.images.load(cell.path)
    image.colorspace_settings.name = "sRGB"
    add_text(cell.title, x + CELL / 2, y + 24, 20, material)
    add_quad(x, y + TITLE_HEIGHT, CELL, CELL, emission_material(cell.title, image=image, repeat=cell.repeat))
    draw_swatches(x, y + TITLE_HEIGHT + CELL + 12, cell, material)


def canvas_size(count):
    rows = -(-count // COLUMNS)
    return COLUMNS * (CELL + GUTTER) + GUTTER, rows * ROW_HEIGHT + GUTTER


def add_camera(width, height):
    data = bpy.data.cameras.new("sheet")
    data.type, data.ortho_scale, data.sensor_fit = "ORTHO", width, "HORIZONTAL"
    camera = bpy.data.objects.new("sheet", data)
    camera.location = (width / 2, -height / 2, 10.0)
    bpy.context.scene.collection.objects.link(camera)
    bpy.context.scene.camera = camera


def write_materials_sheet(outdir, work, samples, percent):
    cells = texture_cells(level.TEXTURE_DIR, work)
    width, height = canvas_size(len(cells))
    scene = scene_kit.configure_scene(width * percent // 100, height * percent // 100, samples)
    add_quad(0, 0, width, height, emission_material("canvas", BACKGROUND), depth=-1.0)
    text = emission_material("text", TEXT_COLOUR)
    for index, cell in enumerate(cells):
        draw_cell(index, cell, text)
    add_camera(width, height)
    path = os.path.join(work, "materials.png")
    chasm_render.render_to(scene, path)
    pngio.write_png(os.path.join(outdir, "preview_materials.png"), chasm_render.read_render(path))
