"""The 15 chasm pieces in their authored orientation (art bible 1b.5). Pure Python, no Blender.

Crack pieces are floored at 0.8 tile below the ground, valley pieces at 0.5. Pieces with two hash variants are built
with different seeds. `build_piece_mesh(name, variant)` returns triangles in the vertex layout of chasm_shape.
"""

from chasm_arms import ArmSpec, arm_chain, ellipse_loop
from chasm_mesh import build_piece
from chasm_shape import Chain
from chasm_valley import (
    crack_mouth_chains,
    north_east_wrap,
    outer_corner_chain,
    south_wall,
)

CRACK_DEPTH = 0.8
VALLEY_DEPTH = 0.5
JUNCTION = ArmSpec(-0.05, 0.05, (0.0, 0.15), 1)
STRAIGHT = ArmSpec(-0.10, 0.17, (0.0, 0.13, 0.26), 0)
END_CAP = ArmSpec(-0.04, 0.05, (0.0, 0.15), 5)
CROSS = ArmSpec(-0.04, 0.04, (0.0, 0.15), 0)
WALL_XS = (-0.5, -0.375, -0.25, -0.125, 0.0, 0.125, 0.25, 0.375, 0.5)
SHORT_WALL_XS = (-0.5, -0.33, -0.16, 0.0, 0.16, 0.33, 0.5)
MOUTH_XS = (-0.5, -0.33, -0.16, 0.0, 0.16, 0.32, 0.44, 0.5)


def crack_isolated(variant):
    return [ellipse_loop(11, 10, (0.38, 0.2))], CRACK_DEPTH


def crack_end_cap(variant):
    return [arm_chain(0, 0, (21, 22), END_CAP)], CRACK_DEPTH


def crack_straight(variant):
    seed = 31 + 10 * variant
    return [arm_chain(0, 2, (seed, seed + 1), STRAIGHT), arm_chain(2, 0, (seed + 2, seed + 3), STRAIGHT)], CRACK_DEPTH


def crack_corner(variant):
    return [arm_chain(0, 1, (41, 42), JUNCTION), arm_chain(1, 0, (43, 44), JUNCTION)], CRACK_DEPTH


def crack_t(variant):
    return [arm_chain(0, 1, (51, 52), JUNCTION), arm_chain(1, 2, (53, 54), JUNCTION), arm_chain(2, 0, (55, 56), JUNCTION)], CRACK_DEPTH


def crack_cross(variant):
    chains = [arm_chain(side, (side + 1) % 4, (61 + 2 * side, 62 + 2 * side), CROSS) for side in range(4)]
    return chains, CRACK_DEPTH


def valley_interior(variant):
    return [], VALLEY_DEPTH


def valley_edge(variant):
    return [Chain(south_wall(71 + 10 * variant, WALL_XS))], VALLEY_DEPTH


def valley_edge_inner_corner(variant):
    return [Chain(south_wall(91, SHORT_WALL_XS)), north_east_wrap(92)], VALLEY_DEPTH


def valley_edge_mouth(variant):
    chains = crack_mouth_chains(101)
    return [Chain(south_wall(103, MOUTH_XS, lift_to_mouth=True)), chains[1]], VALLEY_DEPTH


def valley_outer_corner(variant):
    return [outer_corner_chain(111)], VALLEY_DEPTH


def valley_inner_corner(variant):
    return [north_east_wrap(121, 7)], VALLEY_DEPTH


def valley_crack_mouth(variant):
    return crack_mouth_chains(131), VALLEY_DEPTH


BUILDERS = {
    "isolated": crack_isolated,
    "end_cap": crack_end_cap,
    "straight": crack_straight,
    "corner": crack_corner,
    "t": crack_t,
    "cross": crack_cross,
    "interior": valley_interior,
    "edge": valley_edge,
    "edge_inner_corner": valley_edge_inner_corner,
    "edge_mouth": valley_edge_mouth,
    "outer_corner": valley_outer_corner,
    "inner_corner": valley_inner_corner,
    "crack_mouth": valley_crack_mouth,
}
VARIANT_COUNTS = {"straight": 2, "edge": 2}
PIECE_NAMES = tuple(BUILDERS)


CRACK_PIECES = ("isolated", "end_cap", "straight", "corner", "t", "cross")


def node_name(piece, variant):
    prefix = "crack" if piece in CRACK_PIECES else "valley"
    suffix = "_" + "ab"[variant] if VARIANT_COUNTS.get(piece, 1) > 1 else ""
    return f"{prefix}_{piece}{suffix}"


def node_names():
    return [node_name(piece, variant) for piece in PIECE_NAMES for variant in range(VARIANT_COUNTS.get(piece, 1))]


def all_piece_meshes():
    return [(node_name(piece, variant), build_piece_mesh(piece, variant)) for piece in PIECE_NAMES for variant in range(VARIANT_COUNTS.get(piece, 1))]


def build_piece_mesh(name, variant=0):
    chains, depth = BUILDERS[name](variant)
    return build_piece(chains, depth)


__all__ = ["all_piece_meshes", "build_piece_mesh", "node_names"]
