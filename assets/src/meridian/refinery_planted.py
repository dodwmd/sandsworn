"""A model with one extra box, for the self-tests of the checks (plain Python with numpy, no Blender)."""

import numpy as np

FACES = ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3))


def box_triangles(xs, ys, zs):
    corners = np.array([[x, y, z] for z in zs for y in ys for x in xs])
    return np.array([corners[[a, b, c]] for a, b, c, d in FACES for a, b, c in ((a, b, c), (a, c, d))])


class PlantedBox:
    """The model with a part named `planted`: a box of the given x, y and z spans."""

    def __init__(self, model, xs, ys, zs):
        self.model = model
        self.box = (xs, ys, zs)

    def __getattr__(self, name):
        return getattr(self.model, name)

    def triangles_by_part(self):
        by_part = self.model.triangles_by_part()
        by_part["planted"] = box_triangles(*self.box)
        return by_part
