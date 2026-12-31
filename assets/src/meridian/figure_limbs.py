"""Parametric limb, hip and head builders shared by the two infantry models (each model passes its own dimensions)."""

from dataclasses import dataclass

from figure_part import box, taper
from harvester_geo import IRON, LIME, OXIDE, RUBBER, SLAG, V, lerp, rect_pts
from scout_buggy_geo import BPart


@dataclass(frozen=True)
class LegSpec:
    x: float
    hip_z: float
    hip_half: tuple
    ankle_half: tuple
    boot_top: float
    boot_half: tuple
    boot_reach: tuple
    greave: bool


@dataclass(frozen=True)
class ArmSpec:
    x: float
    shoulder_z: float
    top_half: tuple
    wrist_half: tuple
    wrist_z: float
    glove_z: float
    tilt_deg: float


@dataclass(frozen=True)
class HelmetSpec:
    base_z: float
    top_z: float
    base_half: tuple
    top_half: tuple
    band: tuple
    face_z: float
    brow: tuple | None


def hips(hp, z, half, belt_region=IRON):
    P = BPart("hips", hp, (0.0, 0.0, z))
    box(P, -half[0], half[0], -half[1], half[1], z - 0.04, z + 0.05, OXIDE, ch=0.012 if hp else 0.0)
    box(P, -half[0], half[0], -half[1], half[1], z + 0.015, z + 0.04, belt_region, ch=0.0, bolts=0.05)
    return P


def kneepad(P, spec, cx):
    def front(z):
        return lerp(spec.ankle_half[1], spec.hip_half[1], (z - spec.boot_top) / (spec.hip_z - spec.boot_top))

    quad = [V(cx - 0.04, front(0.23), 0.23), V(cx + 0.04, front(0.23), 0.23), V(cx + 0.04, front(0.30), 0.30), V(cx - 0.04, front(0.30), 0.30)]
    P.plate(quad, 0.014, OXIDE, V(0, 1, 0), ch=0.0)
    if spec.greave:
        shin = [V(cx - 0.035, front(0.12), 0.12), V(cx + 0.035, front(0.12), 0.12), V(cx + 0.035, front(0.20), 0.20), V(cx - 0.035, front(0.20), 0.20)]
        P.plate(shin, 0.012, IRON, V(0, 1, 0), ch=0.0)


def leg(hp, side, spec):
    cx = side * spec.x
    P = BPart(f"leg_{'L' if side < 0 else 'R'}", hp, (cx, 0.0, spec.hip_z))
    a, h = spec.ankle_half, spec.hip_half
    taper(P, (cx - a[0], cx + a[0], -a[1], a[1]), spec.boot_top, (cx - h[0], cx + h[0], -h[1], h[1]), spec.hip_z, SLAG, ch=0.0, flat_bottom=False)
    kneepad(P, spec, cx)
    bx, (back, toe) = spec.boot_half, spec.boot_reach
    box(P, cx - bx - 0.006, cx + bx + 0.006, back - 0.01, toe + 0.025, 0.0, 0.03, RUBBER, ch=0.0, flat_bottom=False)
    taper(P, (cx - bx, cx + bx, back, toe), 0.03, (cx - bx + 0.004, cx + bx - 0.004, back + 0.008, toe - 0.01), spec.boot_top, IRON, ch=0.0, flat_bottom=False)
    return P


def arm(hp, side, spec):
    cx = side * spec.x
    pivot = V(cx, 0.0, spec.shoulder_z)
    P = BPart(f"arm_{'L' if side < 0 else 'R'}", hp, pivot)
    t, w = spec.top_half, spec.wrist_half
    sleeve = rect_pts((cx - w[0], cx + w[0], -w[1], w[1]), spec.wrist_z, (cx - t[0], cx + t[0], -t[1], t[1]), spec.shoulder_z - 0.01)
    P.hexa(sleeve, SLAG, ch=0.0, flat_bottom=False)
    P.drop_face(sleeve, "T")
    box(P, cx - w[0], cx + w[0], -w[1], w[1] + 0.005, spec.glove_z, spec.wrist_z, IRON, ch=0.0, flat_bottom=False)
    P.rotate("X", spec.tilt_deg, pivot)
    return P


def helmet_half(spec, z):
    t = (z - spec.base_z) / (spec.top_z - spec.base_z)
    return tuple(lerp(b, e, t) for b, e in zip(spec.base_half, spec.top_half))


def helmet_ring(P, spec, z0, z1, region):
    (x0, y0), (x1, y1) = helmet_half(spec, z0), helmet_half(spec, z1)
    pts = rect_pts((-x0, x0, -y0, y0), z0, (-x1, x1, -y1, y1), z1)
    P.hexa(pts, region, ch=0.01 if z1 >= spec.top_z - 0.001 else 0.0, flat_bottom=False)
    if z1 < spec.top_z - 0.001:
        P.drop_face(pts, "T")


def brow_plate(P, spec, front):
    half_x, z0, z1 = spec.brow
    box(P, -half_x, half_x, front - 0.002, front + 0.016, z0, z1, IRON, drop=("K",), ch=0.0, bolts=0.03)


def head(hp, spec, neck_z, neck_bottom):
    P = BPart("head", hp, (0.0, 0.0, neck_z))
    P.cyl(V(0, 0, neck_bottom), V(0, 0, spec.face_z), 0.034, segs=8 if hp else 5, region=OXIDE)
    P.drop_plane((0, 0, neck_bottom), (0, 0, -1))
    face = rect_pts((-0.052, 0.052, -0.05, 0.07), spec.face_z, (-0.052, 0.052, -0.05, 0.07), spec.base_z)
    P.hexa(face, OXIDE, ch=0.0, flat_bottom=False)
    P.drop_face(face, "T")
    band_lo, band_hi = spec.band
    helmet_ring(P, spec, spec.base_z, band_lo, IRON)
    helmet_ring(P, spec, band_lo, band_hi, LIME)
    helmet_ring(P, spec, band_hi, spec.top_z, IRON)
    if spec.brow:
        brow_plate(P, spec, helmet_half(spec, spec.base_z)[1])
    return P
