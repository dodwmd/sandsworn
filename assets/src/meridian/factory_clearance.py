"""Bake-cage clearance of the factory low poly in every wear state (the checks are slab_works_clearance's).

blender -b --factory-startup --python-exit-code 1 --python factory_clearance.py [-- verbose]
GAP: a face whose outward ray meets another face closer than the bake cage extrusion (0.035 tile). CONTACT: a face with
another part's surface within 2 mm behind it, a hidden contact face that was not deleted. The door and the bridge crane are
checked in their damaged pose. Prints CLEARANCE_OK, or one line per (part, other part) pair, and exits non-zero.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import factory_geo
import slab_works_clearance

if __name__ == "__main__":
    slab_works_clearance.main(factory_geo)
