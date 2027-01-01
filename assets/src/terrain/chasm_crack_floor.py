"""The composed crack floor of art bible 1b.3, defined once: the GLB extras, the README, the texture check and the Blender preview use it.

Pure Python. Colours are linear RGB. The floor map is darkened by a factor and the depth mask R, then raised to a minimum HSV value
(the largest channel) by scaling all three channels, so the hue and saturation of the floor survive.
"""

FACTOR = 0.29
VALUE_FLOOR_LINEAR = 0.0197
FORMULA = "c = floor x crackFloorFactor x depth.r; crack floor = c x max(1, valueFloorLinear / max(c.r, c.g, c.b))"


def darkened(floor, shade):
    return tuple(channel * FACTOR * shade for channel in floor)


def raised_to_value_floor(colour):
    peak = max(colour)
    scale = max(1.0, VALUE_FLOOR_LINEAR / peak) if peak > 0.0 else 1.0
    return tuple(channel * scale for channel in colour)


def crack_floor(floor, shade):
    """The crack floor colour for a linear floor texel and a depth mask R in 0..1."""
    return raised_to_value_floor(darkened(floor, shade))
