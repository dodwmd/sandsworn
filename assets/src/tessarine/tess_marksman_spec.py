"""The marksman as a figure spec for the shared Tessarine checks, and its class box rule (chapter 00 1.3, width x length x height)."""

import tess_marksman_clearance
from tess_figure_spec import FigureSpec
from tess_marksman_data import MODEL

CANVAS_PARTS = ("head", "neck_cloth", "mantle")
FRAME_PARTS = ("leg_L", "leg_R", "hips")
SPEC = FigureSpec(MODEL, MODEL["tri_target"], "smoke_cloak", tess_marksman_clearance, CANVAS_PARTS, FRAME_PARTS)
AXES = ("width", "length", "height")


def box_problems(size, wear, label):
    """The rest pose fills the class box within the model's tolerance; the damaged states only print."""
    print(f"BOX {label} width {size[0]:.3f} length {size[1]:.3f} height {size[2]:.3f} (box {MODEL['box']})")
    if wear != 100:
        return []
    tolerance = MODEL["box_tolerance"]
    return [f"{label}: {axis} {size[i]:.3f} is not {target} within {100 * tolerance:.0f}%" for i, (axis, target) in enumerate(zip(AXES, MODEL["box"])) if abs(size[i] - target) > tolerance * target]
