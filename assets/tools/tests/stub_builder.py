"""Fixture: the smallest builder check_determinism.sh accepts (geo.build, merged_mesh, uvstore.load_uv, MAPS).

SANDSWORN_STUB_JITTER=1 makes every build differ, to prove the determinism check fails on it.
"""

import os
import random
import types

import bpy

CORNERS = [(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)]
UVS = [(0, 0), (1, 0), (1, 1), (0, 1)]
MAPS = {}


def build(_high, _wear):
    jitter = random.random() if os.environ.get("SANDSWORN_STUB_JITTER") else 0.0
    return [(x, y, z + jitter) for x, y, z in CORNERS], None


def merged_mesh(parts, name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(parts, [], [(0, 1, 2, 3)])
    layer = mesh.uv_layers.new(name="uv")
    for loop, uv in zip(layer.data, UVS):
        loop.uv = uv
    return mesh


def load_uv(_obj, _maps, _wear):
    return True


geo = types.SimpleNamespace(build=build)
uvstore = types.SimpleNamespace(load_uv=load_uv)
