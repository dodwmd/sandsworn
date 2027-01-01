"""Export gate and edge profiles for chasm piece meshes (art bible 1b.4, 1b.5). Pure Python.

The gate is the one-tile counterpart of assets/tools/export_glb.py: at most 80 triangles, inside the tile footprint, ground at z 0,
no inverted faces, every wall facing the opening by its winding, the whole tile covered once from above, and every ground-level edge sample reachable.
An edge profile is the height of the top surface sampled along a tile edge; two pieces that share an edge must have equal profiles.
"""

MAX_TRIANGLES = 80
SAMPLES = 160
TOLERANCE = 1e-6
FOOTPRINT = 0.5 + 1e-9
RIM_RISE = 0.03
FACE_PROBE = 0.01
SIDES = ((1.0, 0.0), (0.0, 1.0), (-1.0, 0.0), (0.0, -1.0))


def area(a, b, c):
    return ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2.0


def height_at(triangles, x, y):
    """Highest z of the top surface at a point, or None when no face covers it."""
    best = None
    for a, b, c in triangles:
        total = area(a, b, c)
        if total <= 1e-12:
            continue
        w0, w1, w2 = area((x, y), b, c) / total, area(a, (x, y), c) / total, area(a, b, (x, y)) / total
        if min(w0, w1, w2) >= -1e-9:
            z = w0 * a[2] + w1 * b[2] + w2 * c[2]
            best = z if best is None else max(best, z)
    return best


def edge_profile(triangles, side):
    """Heights along the edge on side 0..3 (E, N, W, S), listed west to east or south to north."""
    dx, dy = SIDES[side]
    samples = []
    for index in range(SAMPLES):
        along = -0.5 + (index + 0.5) / SAMPLES
        samples.append(height_at(triangles, dx * 0.5 if dx else along, dy * 0.5 if dy else along))
    return samples


def profiles_differ(first, second):
    return any(a is None or b is None or abs(a - b) > TOLERANCE for a, b in zip(first, second, strict=True))


def gate_failures(name, triangles):
    failures = []
    if len(triangles) > MAX_TRIANGLES:
        failures.append(f"{name}: {len(triangles)} triangles, limit {MAX_TRIANGLES}")
    points = [v for t in triangles for v in t]
    if any(abs(v[0]) > FOOTPRINT or abs(v[1]) > FOOTPRINT for v in points):
        failures.append(f"{name}: outside the tile footprint")
    if max(v[2] for v in points) > RIM_RISE + 1e-9:
        failures.append(f"{name}: higher than the rim")
    if any(area(*t) < -1e-9 for t in triangles):
        failures.append(f"{name}: a face points down")
    covered = sum(area(*t) for t in triangles)
    if abs(covered - 1.0) > 1e-6:
        failures.append(f"{name}: top view covers {covered:.6f} of the tile")
    return failures + wall_failures(name, triangles)


def is_wall(triangle):
    a, b, c = triangle
    flat_in_plan = abs(area(a, b, c)) <= 1e-12
    return flat_in_plan and any(abs(a[i] - b[i]) + abs(b[i] - c[i]) > 1e-9 for i in range(3))


def horizontal_normal(a, b, c):
    """Unit horizontal part of the winding normal of a vertical face, in game axes."""
    ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
    vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
    nx, ny = uy * vz - uz * vy, uz * vx - ux * vz
    length = (nx * nx + ny * ny) ** 0.5
    return nx / length, ny / length


def wall_faces_opening(wall, surface):
    """True when the winding normal points to the lower side: the surface in front is below the wall, the one behind is above its centre."""
    centre = tuple(sum(v[i] for v in wall) / 3.0 for i in range(3))
    nx, ny = horizontal_normal(*wall)
    front = height_at(surface, centre[0] + FACE_PROBE * nx, centre[1] + FACE_PROBE * ny)
    behind = height_at(surface, centre[0] - FACE_PROBE * nx, centre[1] - FACE_PROBE * ny)
    return front is not None and behind is not None and front < centre[2] < behind


def wall_failures(name, triangles):
    surface = [t for t in triangles if not is_wall(t)]
    walls = [t for t in triangles if is_wall(t)]
    bad = [t for t in walls if not wall_faces_opening(t, surface)]
    return [f"{name}: {len(bad)} of {len(walls)} wall faces do not face the opening by their winding"] if bad else []
