"""Sandwyrm poses as node transforms (pure data, no Blender), shared by the render script and the GLB check.

The exported model (REST) is the fully surfaced arch with the mouth closed and the heap folded inside it. Every other pose is a stack of node transforms on
top of the damage rest pose, applied about each node's own origin (all nodes keep identity rotation):

  trunk      moves down by `sink` tiles (the plates, head and jaws ride with it)
  plate_08..11 move up by `front_lift` tiles (the front plates lift and shed sand in the hunt; a tilt would cut through
             the shingle joint, so it is a lift)
  mandible_L rotates about Z by +`jaw`, mandible_R by -`jaw` (opening outward)
  scoop      rotates about X by -`scoop` degrees (the lower jaw drops)
  heap       scales by (`heap_x`, `heap_y`, `heap_z`) about its own origin and moves by `heap_dy` along y. At rest it is
             folded under the plate skirts; the poses scale it out to the line where the body breaches the sand and
             build the bow wave. The spray anchors are its children, so they stay on that line at z 0.

Emerging and submerging are the same transforms interpolated: submerged -> idle -> roam -> hunt -> devour, and back.
Surfaced heights follow chapter 01 section 4.6: idle ridge 0.15, travelling 0.35, devour crest 0.9.
"""

SUNK_BODY = 0.95
FRONT_LIFT_PLATES = (8, 9, 10, 11)

POSES = {
    "submerged": {"sink": SUNK_BODY, "front_lift": 0.0, "jaw": 0.0, "scoop": 0.0, "heap_x": 1.4, "heap_y": 1.3, "heap_z": 2.2, "heap_dy": -0.05},
    "idle": {"sink": 0.75, "front_lift": 0.0, "jaw": 0.0, "scoop": 0.0, "heap_x": 1.84, "heap_y": 1.11, "heap_z": 3.0, "heap_dy": -0.04},
    "roam": {"sink": 0.60, "front_lift": 0.0, "jaw": 0.0, "scoop": 0.0, "heap_x": 2.49, "heap_y": 1.73, "heap_z": 4.5, "heap_dy": 0.02},
    "hunt": {"sink": 0.52, "front_lift": 0.03, "jaw": 0.0, "scoop": 0.0, "heap_x": 2.7, "heap_y": 2.0, "heap_z": 4.8, "heap_dy": 0.04},
    "devour": {"sink": 0.0, "front_lift": 0.0, "jaw": 100.0, "scoop": 34.0, "heap_x": 9.0, "heap_y": 4.8, "heap_z": 3.5, "heap_dy": 0.2},
    "retreat": {"sink": 0.45, "front_lift": 0.0, "jaw": 10.0, "scoop": 6.0, "heap_x": 2.83, "heap_y": 2.24, "heap_z": 4.8, "heap_dy": 0.07},
}
REST = {"sink": 0.0, "front_lift": 0.0, "jaw": 0.0, "scoop": 0.0, "heap_x": 1.0, "heap_y": 1.0, "heap_z": 1.0, "heap_dy": 0.0}
SURFACED = dict(POSES["devour"], jaw=0.0, scoop=0.0)
EMERGE = ("submerged", "idle", "roam", "hunt", "devour")


def blend(first, second, t):
    return {key: first[key] + (second[key] - first[key]) * t for key in first}


def emerge_frame(t):
    """The pose t in 0..1 along the emerging sequence (reverse t for submerging)."""
    span = t * (len(EMERGE) - 1)
    i = min(int(span), len(EMERGE) - 2)
    return blend(POSES[EMERGE[i]], POSES[EMERGE[i + 1]], span - i)
