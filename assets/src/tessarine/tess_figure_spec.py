"""What a Tessarine figure check reads about its model, as one value: the check functions take it instead of module globals."""

from typing import Any, NamedTuple


class FigureSpec(NamedTuple):
    model: dict
    tri_target: int
    smoke_anchor: str
    clearance: Any
    canvas_parts: tuple
    frame_parts: tuple
