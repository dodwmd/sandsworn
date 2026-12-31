import os

import bpy

MODULE = "blender_mcp"


def boot():
    bpy.ops.preferences.addon_enable(module=MODULE)
    port = os.environ.get("SANDSWORN_MCP_PORT")
    prefs = bpy.context.preferences.addons[MODULE].preferences
    if port:
        prefs.port = int(port)
    prefs.auto_start_server = True


boot()
