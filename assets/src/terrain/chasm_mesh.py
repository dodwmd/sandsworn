"""Faces of a chasm piece from its chains: wall, lip, ground and floor. Pure Python, no Blender. See chasm_shape for the vertex layout."""

from chasm_shape import (
    HALF,
    LIP_BAND_V,
    LIP_RISE,
    OPEN_FLOOR_AO,
    WALL_TOP_V,
    Chain,
    boundary_walk,
    foot_ao,
    outer_points,
    perimeter,
    run_coordinates,
    vertex,
)
from chasm_tri import triangulate

RAMP_TOLERANCE = 1e-9


def wall_vertices(chain, index, run):
    x, y, z = chain.points[index % len(chain.points)]
    top = vertex(x, y, LIP_RISE, 1.0, 1.0, 0.0, run, WALL_TOP_V)
    bottom = vertex(x, y, z, 1.0, foot_ao(z), 0.0, run, WALL_TOP_V + z - LIP_RISE)
    return top, bottom


def lip_vertices(chain, outer, index, run):
    x, y, _ = chain.points[index % len(chain.points)]
    ox, oy, _ = outer[index % len(outer)]
    return vertex(x, y, LIP_RISE, 1.0, 1.0, 0.0, run, LIP_BAND_V[1]), vertex(ox, oy, 0.0, 1.0, 1.0, 0.0, run, LIP_BAND_V[0])


def wall_and_lip(chain):
    triangles = []
    outer, runs = outer_points(chain), run_coordinates(chain)
    count = len(chain.points)
    for index in range(count if chain.closed else count - 1):
        top_a, bottom_a = wall_vertices(chain, index, runs[index])
        top_b, bottom_b = wall_vertices(chain, index + 1, runs[index + 1])
        triangles += [(top_a, top_b, bottom_b), (top_a, bottom_b, bottom_a)]
        lip_a, out_a = lip_vertices(chain, outer, index, runs[index])
        lip_b, out_b = lip_vertices(chain, outer, index + 1, runs[index + 1])
        triangles += [(lip_a, out_a, out_b), (lip_a, out_b, lip_b)]
    return triangles


def ground_vertex(x, y):
    return vertex(x, y, 0.0, 0.0, 1.0, 1.0)


def ground_faces(chains):
    triangles = []
    for chain in chains:
        outer = [ground_vertex(x, y) for x, y, _ in outer_points(chain)]
        if chain.closed:
            square = [ground_vertex(*corner) for corner in ((HALF, -HALF), (HALF, HALF), (-HALF, HALF), (-HALF, -HALF))]
            triangles += triangulate(square, [outer])
            continue
        walk = [ground_vertex(*corner) for corner in boundary_walk(outer[-1], outer[0], counter_clockwise=False)]
        triangles += triangulate(outer + walk)
    if not chains:
        return []
    return triangles


def floor_vertex(x, y, z, ao):
    return vertex(x, y, z, 0.0, ao)


def chain_floor_points(chain):
    return [floor_vertex(x, y, z, foot_ao(z)) for x, y, z in chain.points]


def has_ramp(chain, at_end):
    points = chain.points
    a, b = (points[-1], points[-2]) if at_end else (points[0], points[1])
    return abs(a[2] - b[2]) > RAMP_TOLERANCE


def following_chain(chains, chain):
    end = perimeter(*chain.points[-1][:2])
    return min(chains, key=lambda other: (perimeter(*other.points[0][:2]) - end) % 4.0 or 4.0)


def floor_loop(chains, depth):
    """The opening as one polygon plus the ramp quads where a chain ends in a mouth."""
    ring, ramps = [], []
    ordered = sorted(chains, key=lambda c: perimeter(*c.points[0][:2]))
    for chain in ordered:
        points = chain_floor_points(chain)
        nxt = following_chain(ordered, chain)
        trimmed = points[1:] if has_ramp(chain, False) else points
        if has_ramp(chain, True):
            trimmed = trimmed[:-1]
            mouth = [points[-1], chain_floor_points(nxt)[0], chain_floor_points(nxt)[1], points[-2]]
            ramps.append(mouth)
        ring += trimmed
        ring += [floor_vertex(x, y, -depth, OPEN_FLOOR_AO) for x, y in boundary_walk(points[-1], chain_floor_points(nxt)[0], counter_clockwise=True)]
    return ring, ramps


def floor_faces(chains, depth):
    open_chains = [c for c in chains if not c.closed]
    if not chains:
        corners = ((HALF, -HALF), (HALF, HALF), (-HALF, HALF), (-HALF, -HALF))
        return triangulate([floor_vertex(x, y, -depth, OPEN_FLOOR_AO) for x, y in corners])
    if not open_chains:
        return triangulate([floor_vertex(x, y, z, foot_ao(z)) for x, y, z in chains[0].points])
    ring, ramps = floor_loop(open_chains, depth)
    triangles = triangulate(ring)
    for quad in ramps:
        triangles += triangulate(quad)
    return triangles


def build_piece(chains, depth):
    triangles = []
    for chain in chains:
        triangles += wall_and_lip(chain)
    triangles += ground_faces(chains) + floor_faces(chains, depth)
    return triangles


__all__ = ["Chain", "build_piece"]
