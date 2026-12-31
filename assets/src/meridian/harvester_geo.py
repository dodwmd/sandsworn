"""Meridian Glint Harvester geometry, shared by the low-poly game mesh and the high-poly bake source.

Pure geometry: `build(hp, wear)` returns Part objects (bmesh in world space, +Y forward, tiles) and
smoke anchor positions. `hp=True` adds bevels, panel gaps, bolts, vents, hoses and tyre lugs on top
of the SAME large forms, so the baked low-poly matches the high-poly. No randomness beyond fixed
hashes; every finished part is rebuilt in canonical element order (harvester_canon.py). Face layers: region (palette/material id), team (TEAM mask), part (index).
"""

import math

import bmesh
from mathutils import Matrix, Vector

from harvester_canon import canonical_bmesh

IRON, SLAB, OXIDE, SLAG, LIME, CHALK, SCORCH, TEAM, RUBBER, STEEL, ORE, GLASS, GAUGE = range(13)

WHEEL_R, WHEEL_X, WHEEL_H = 0.25, 0.41, 0.10
WHEEL_YS = (0.40, -0.42)
FACES = {
    "B": (0, 3, 2, 1),
    "T": (4, 5, 6, 7),
    "F": (3, 7, 6, 2),
    "K": (0, 1, 5, 4),
    "L": (0, 4, 7, 3),
    "R": (1, 2, 6, 5),
}


def hsh(*v):
    s = sum(a * k for a, k in zip(v, (12.9898, 78.233, 37.719, 4.1414)))
    r = math.sin(s) * 43758.5453
    return r - math.floor(r)


def lerp(a, b, t):
    return a + (b - a) * t


def V(*a):
    return Vector(a)


def rect_pts(r0, z0, r1, z1):
    """Eight corners from two (x0, x1, y0, y1) rectangles at heights z0 (bottom) and z1 (top)."""
    out = []
    for r, z in ((r0, z0), (r1, z1)):
        x0, x1, y0, y1 = r
        out += [V(x0, y0, z), V(x1, y0, z), V(x1, y1, z), V(x0, y1, z)]
    return out


def box_pts(x0, x1, y0, y1, z0, z1):
    return rect_pts((x0, x1, y0, y1), z0, (x0, x1, y0, y1), z1)


class Part:
    def __init__(self, name, hp, pivot=(0.0, 0.0, 0.0)):
        self.name, self.hp, self.pivot = name, hp, Vector(pivot)
        self.bm = bmesh.new()
        self.reg = self.bm.faces.layers.float.new("region")
        self.team = self.bm.faces.layers.float.new("team")
        self.partid = self.bm.faces.layers.float.new("part")

    def face(self, verts, region, team=False):
        f = self.bm.faces.new(verts)
        f[self.reg], f[self.team] = float(region), 1.0 if team else 0.0
        return f

    def transform(self, matrix):
        bmesh.ops.transform(self.bm, matrix=matrix, verts=self.bm.verts)

    def rotate(self, axis, degrees, origin=None):
        origin = self.pivot if origin is None else Vector(origin)
        m = Matrix.Translation(origin) @ Matrix.Rotation(math.radians(degrees), 4, axis) @ Matrix.Translation(-origin)
        self.transform(m)

    def rotate_axis(self, axis, degrees, origin):
        origin = Vector(origin)
        m = Matrix.Translation(origin) @ Matrix.Rotation(math.radians(degrees), 4, Vector(axis).normalized()) @ Matrix.Translation(-origin)
        self.transform(m)

    def shift(self, offset):
        self.transform(Matrix.Translation(Vector(offset)))

    def hexa(self, pts, region=IRON, roles=None, ch=0.0, flat_bottom=True, team=False, panel=0.0, bolts=0.0, drop_bottom=True):
        bm = self.bm
        vs = [bm.verts.new(p) for p in pts]
        roles = roles or {}
        faces = {}
        for key, idx in FACES.items():
            role = roles.get(key, region)
            reg, tm = role if isinstance(role, tuple) else (role, team)
            faces[key] = self.face([vs[i] for i in idx], reg, tm)
        bmesh.ops.recalc_face_normals(bm, faces=list(faces.values()))
        self._uid = getattr(self, "_uid", 0) + 1
        tag = 1000.0 + self._uid
        for f in faces.values():
            f[self.partid] = tag
        normals = {k: f.normal.copy() for k, f in faces.items()}
        edges = self.box_edges(vs, flat_bottom)
        width = ch if ch else (0.0045 if self.hp else 0.0)
        if width and edges:
            width = min(width, 0.42 * min(e.calc_length() for e in edges))
            res = bmesh.ops.bevel(
                bm, geom=list(edges), offset=width, offset_type="OFFSET",
                segments=3 if self.hp else 1, profile=0.6, affect="EDGES",
            )
            for f in res["faces"]:
                nb = next((n for e in f.edges for n in e.link_faces if n is not f and n.is_valid), None)
                if nb is not None:
                    f[self.reg], f[self.team] = nb[self.reg], nb[self.team]
                f[self.partid] = tag
            mine = [f for f in bm.faces if f[self.partid] == tag]
            faces = {}
            for key, n in normals.items():
                cand = [f for f in mine if f.normal.dot(n) > 0.999]
                if cand:
                    faces[key] = max(cand, key=lambda f: f.calc_area())
        if drop_bottom and "B" in faces and faces["B"].is_valid:
            bmesh.ops.delete(bm, geom=[faces.pop("B")], context="FACES_ONLY")
        if self.hp:
            panel, bolts = panel * 0.75, bolts * 0.8
            for key, f in faces.items():
                if key == "B" or not f.is_valid:
                    continue
                if panel and f.calc_area() > 0.035:
                    self.panelize(f, panel)
                elif bolts and f.calc_area() > 0.02:
                    self.bolt_ring(f, bolts)
        return faces

    @staticmethod
    def box_edges(vs, flat_bottom):
        """Edges between the box corners, ordered by corner slot so bevel output order never depends on hashing."""
        slot = {v: i for i, v in enumerate(vs)}
        found = {}
        for v in vs:
            for e in v.link_edges:
                a, b = (slot.get(x) for x in e.verts)
                if a is not None and b is not None:
                    found[(min(a, b), max(a, b))] = e
        if flat_bottom:
            found = {k: e for k, e in found.items() if not (k[0] < 4 and k[1] < 4)}
        return [found[k] for k in sorted(found)]

    def split_grid(self, f, us, vs):
        """Replace quad face f by a grid with cut positions us, vs in 0..1. Returns {(i, j): face}."""
        bm = self.bm
        v = [x.co.copy() for x in f.verts]
        reg, tm = f[self.reg], f[self.team]
        grid = {}

        def at(u, w):
            return (v[0].lerp(v[1], u)).lerp(v[3].lerp(v[2], u), w)

        verts = [[bm.verts.new(at(u, w)) for u in us] for w in vs]
        bmesh.ops.delete(bm, geom=[f], context="FACES_ONLY")
        out = {}
        for j in range(len(vs) - 1):
            for i in range(len(us) - 1):
                q = self.face([verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]], reg, tm > 0.5)
                grid[(i, j)] = q
        out.update(grid)
        return out

    def recess(self, faces, depth, thickness, region=None):
        res = bmesh.ops.inset_individual(self.bm, faces=faces, thickness=thickness, depth=-depth)
        for f in faces:
            if region is not None:
                f[self.reg] = float(region)
        return res

    def panelize(self, f, cell):
        a, b = (f.verts[0].co - f.verts[1].co).length, (f.verts[0].co - f.verts[3].co).length
        nu, nv = max(1, round(a / cell)), max(1, round(b / cell))
        if len(f.verts) != 4:
            return
        cells = self.split_grid(f, [i / nu for i in range(nu + 1)], [j / nv for j in range(nv + 1)])
        self.recess(list(cells.values()), 0.0032, 0.0022)
        for cf in cells.values():
            self.bolt_ring(cf, 0.07, inset=0.014)

    def cut_rect(self, f, u0, u1, v0, v1, depth, region, thickness=0.003):
        cells = self.split_grid(f, [0, u0, u1, 1], [0, v0, v1, 1])
        mid = cells[(1, 1)]
        self.recess([mid], depth, thickness, region)
        return mid

    def slots(self, f, count, depth, region, u=(0.12, 0.88), v=(0.1, 0.9)):
        us, vs = [0.0], [0.0]
        for k in range(count):
            a = lerp(v[0], v[1], k / count)
            vs += [a, a + (v[1] - v[0]) / count * 0.55]
        vs.append(1.0)
        us += [u[0], u[1], 1.0]
        cells = self.split_grid(f, us, vs)
        slot_faces = [cells[(1, j)] for j in range(1, len(vs) - 1, 2)]
        self.recess(slot_faces, depth, 0.0, region)

    def bolt_ring(self, f, spacing, inset=0.02, r=0.0075):
        if not self.hp or f.calc_area() < 0.0008:
            return
        n = f.normal.copy()
        vv = [x.co.copy() for x in f.verts]
        c = sum(vv, Vector()) / len(vv)
        for i in range(len(vv)):
            a, b = vv[i].lerp(c, inset / max((vv[i] - c).length, 1e-6)), vv[(i + 1) % len(vv)].lerp(c, inset / max((vv[(i + 1) % len(vv)] - c).length, 1e-6))
            steps = max(1, int((a - b).length / spacing))
            for k in range(steps):
                self.bolt(a.lerp(b, k / steps), n, r)

    def bolt(self, p, n, r=0.0075, h=0.006, region=STEEL):
        basis = n.normalized().to_track_quat("Z", "Y").to_matrix()
        ring_lo = [self.bm.verts.new(p + basis @ V(r * math.cos(t * math.pi / 3), r * math.sin(t * math.pi / 3), 0)) for t in range(6)]
        ring_hi = [self.bm.verts.new(p + basis @ V(0.8 * r * math.cos(t * math.pi / 3), 0.8 * r * math.sin(t * math.pi / 3), h)) for t in range(6)]
        for i in range(6):
            j = (i + 1) % 6
            self.face([ring_lo[i], ring_lo[j], ring_hi[j], ring_hi[i]], region)
        self.face(ring_hi, region)

    def cyl(self, p0, p1, r0, r1=None, segs=8, region=IRON, caps=True, team=False, rot=0.0):
        r1 = r0 if r1 is None else r1
        p0, p1 = Vector(p0), Vector(p1)
        axis = (p1 - p0).normalized()
        basis = axis.to_track_quat("Z", "Y").to_matrix()
        rings = []
        for p, r in ((p0, r0), (p1, r1)):
            rings.append([self.bm.verts.new(p + basis @ V(r * math.cos(rot + t * 2 * math.pi / segs), r * math.sin(rot + t * 2 * math.pi / segs), 0)) for t in range(segs)])
        fs = []
        for i in range(segs):
            j = (i + 1) % segs
            fs.append(self.face([rings[0][i], rings[0][j], rings[1][j], rings[1][i]], region, team))
        if caps:
            fs.append(self.face(rings[0][::-1], region, team))
            fs.append(self.face(rings[1], region, team))
        bmesh.ops.recalc_face_normals(self.bm, faces=fs)
        return fs

    def lathe(self, profile, centre, steps, region_of, rot=0.0):
        """Revolve (x, r) points about the X axis through centre; closed solid when ends touch the axis."""
        cx, cy, cz = centre
        rings = []
        for x, r in profile:
            if r < 1e-6:
                rings.append([self.bm.verts.new((cx + x, cy, cz))])
            else:
                rings.append([self.bm.verts.new((cx + x, cy + r * math.cos(rot + k * 2 * math.pi / steps), cz + r * math.sin(rot + k * 2 * math.pi / steps))) for k in range(steps)])
        fs = []
        for a, b, pa, pb in zip(rings, rings[1:], profile, profile[1:]):
            reg, tm = region_of(pa, pb)
            for k in range(steps):
                k2 = (k + 1) % steps
                vs = [a[k % len(a)], a[k2 % len(a)], b[k2 % len(b)], b[k % len(b)]]
                uniq = []
                for v in vs:
                    if v not in uniq:
                        uniq.append(v)
                if len(uniq) >= 3:
                    fs.append(self.face(uniq, reg, tm))
        bmesh.ops.recalc_face_normals(self.bm, faces=fs)
        return fs

    def plate(self, quad, thick, region, hint, inset=0.0, team=False, ch=0.0, roles=None, **kw):
        """A slab on top of a quad, offset along its normal (flipped to face `hint`)."""
        p = [Vector(q) for q in quad]
        c = sum(p, Vector()) / 4
        n = (p[1] - p[0]).cross(p[3] - p[0]).normalized()
        if n.dot(hint) < 0:
            n = -n
        p = [q.lerp(c, inset) for q in p]
        return self.hexa(p + [q + n * thick for q in p], region, roles=roles, team=team, ch=ch, flat_bottom=False, **kw)

    def finish(self, index):
        bm = self.bm
        for f in bm.faces:
            f[self.partid] = float(index)
            f.smooth = True
        for e in bm.edges:
            if len(e.link_faces) == 2:
                e.smooth = e.calc_face_angle(0.0) < math.radians(50 if not self.hp else 30)
            else:
                e.smooth = False
        self.bm = canonical_bmesh(bm)
        self.reg, self.team, self.partid = (self.bm.faces.layers.float[name] for name in ("region", "team", "part"))
        return self


def tri_count(part):
    return sum(max(0, len(f.verts) - 2) for f in part.bm.faces)


def wheel(hp, side, y, wear, tag):
    P = Part(f"wheel_{tag}", hp, (side * WHEEL_X, y, WHEEL_R))
    h, R = WHEEL_H, WHEEL_R
    if hp:
        prof = [(h + 0.02, 0.0), (h + 0.02, 0.06), (h + 0.008, 0.072), (h + 0.008, 0.115), (h - 0.012, 0.13), (h - 0.012, 0.165),
                (h, 0.175), (h, R - 0.05), (h - 0.008, R - 0.028), (h - 0.03, R - 0.006), (h - 0.05, R), (-h + 0.05, R),
                (-h + 0.03, R - 0.006), (-h + 0.008, R - 0.028), (-h, R - 0.05), (-h, 0.0)]
        steps = 40
    else:
        prof = [(h + 0.018, 0.0), (h + 0.018, 0.10), (h, 0.13), (h, R - 0.035), (h - 0.035, R), (-h, R), (-h, 0.0)]
        steps = 10
    sign = side
    prof = [(sign * x, r) for x, r in prof]

    def region_of(a, b):
        mid = (a[1] + b[1]) / 2
        if mid > 0.17 and abs(a[0]) < h + 0.001 or max(a[1], b[1]) > R - 0.08 and mid > 0.17:
            return RUBBER, False
        return (STEEL if hp and mid < 0.1 else IRON), False

    P.lathe(prof, (side * WHEEL_X, y, R), steps, region_of, rot=math.pi / 10 if not hp else 0.0)
    if hp:
        for k in range(8):
            ang = k * math.pi / 4
            p0 = V(side * (WHEEL_X + h + 0.028), y + 0.095 * math.cos(ang), R + 0.095 * math.sin(ang))
            P.cyl(p0, p0 + V(side * 0.012, 0, 0), 0.0105, 0.009, 6, STEEL)
    return P


def fender_plate(hp, side, y, wear, tag):
    P = Part(f"fender_{tag}", hp, (side * 0.548, y, 0.53))
    x0, x1 = (0.512, 0.548) if side > 0 else (-0.548, -0.512)
    pts = rect_pts((x0, x1, y - 0.21, y + 0.21), 0.36, (x0, x1, y - 0.25, y + 0.25), 0.535)
    P.hexa(pts, SLAG, roles={"T": IRON, "B": IRON}, ch=0.012, panel=0.2, bolts=0.07)
    sx = (0.30, 0.548) if side > 0 else (-0.548, -0.30)
    if y < 0:
        P.hexa(box_pts(sx[0], sx[1], y - 0.25, y + 0.25, 0.50, 0.535), IRON, ch=0.0, panel=0.25)
    return P


def chassis(hp, wear):
    P = Part("chassis", hp)
    P.hexa(box_pts(-0.30, 0.30, -0.78, 0.62, 0.10, 0.24), IRON, roles={"L": IRON, "R": IRON, "F": OXIDE, "K": IRON}, ch=0.03, panel=0.28, bolts=0.06)
    P.hexa(box_pts(-0.26, 0.26, -0.03, 0.58, 0.24, 0.53), SLAG, roles={"T": IRON}, ch=0.03, flat_bottom=False, panel=0.24, bolts=0.06)
    P.hexa(rect_pts((-0.36, 0.36, -0.80, -0.70), 0.12, (-0.36, 0.36, -0.80, -0.70), 0.30), IRON, roles={"K": (IRON, False)}, ch=0.02, panel=0.3)
    if hp:
        for k in range(7):
            x = -0.30 + k * 0.088
            P.plate([V(x, -0.8, 0.14), V(x + 0.04, -0.8, 0.14), V(x + 0.08, -0.8, 0.28), V(x + 0.04, -0.8, 0.28)], 0.003, LIME, V(0, -1, 0), ch=0.0)
        for s in (-1, 1):
            for yy in (0.05, 0.46):
                P.cyl(V(s * 0.262, yy, 0.30), V(s * 0.262, yy + 0.16, 0.30), 0.012, segs=6, region=STEEL)
    return P


def deck(hp, wear):
    P = Part("deck", hp)
    pts = rect_pts((-0.50, 0.50, -0.03, 0.66), 0.53, (-0.48, 0.48, -0.03, 0.58), 0.60)
    P.hexa(pts, IRON, roles={"T": SLAB, "F": SLAB, "L": SLAB, "R": SLAB}, ch=0.025, flat_bottom=True, panel=0.22, bolts=0.07, drop_bottom=False)
    if hp:
        for x0, x1, y0, y1 in ((-0.14, 0.14, 0.10, 0.22), (-0.14, 0.14, 0.30, 0.40), (0.20, 0.34, 0.50, 0.58)):
            P.hexa(box_pts(x0, x1, y0, y1, 0.60, 0.608), STEEL, ch=0.004, bolts=0.05)
            P.cyl(V(x0 + 0.03, (y0 + y1) / 2, 0.612), V(x1 - 0.03, (y0 + y1) / 2, 0.612), 0.006, segs=6, region=STEEL)
        for sx in (-1, 1):
            for y in (-0.01, 0.62):
                P.hexa(box_pts(sx * 0.40 - 0.03, sx * 0.40 + 0.03, y - 0.015, y + 0.015, 0.50, 0.53), IRON, ch=0.004, flat_bottom=False)
    return P




FLARE = rect_pts((-0.47, 0.47, -0.76, -0.03), 0.53, (-0.34, 0.34, -0.64, -0.08), 0.78)
MOUTH_Y = (-0.58, -0.14)
FLOOR_Z = 0.545


def side_point(side, u, v):
    """Point on the hopper flare side face: u along Y (0 rear .. 1 front), v up the slope (0 bottom .. 1 top)."""
    idx = (0, 4, 7, 3) if side < 0 else (1, 5, 6, 2)
    p0, p1, p2, p3 = (FLARE[i] for i in idx)
    return p0.lerp(p3, u).lerp(p1.lerp(p2, u), v)


def rear_point(u, v):
    """Point on the hopper rear glacis: u across X (0 left .. 1 right), v up the slope."""
    a, b, c, d = FLARE[0], FLARE[1], FLARE[5], FLARE[4]
    return a.lerp(b, u).lerp(d.lerp(c, u), v)


def hopper(hp, wear):
    P = Part("hopper", hp)
    P.hexa(box_pts(-0.30, 0.30, -0.76, -0.03, 0.22, 0.53), IRON, ch=0.025, panel=0.26, bolts=0.07)
    faces = P.hexa(FLARE, SLAG, roles={"L": SLAB, "R": SLAB, "T": IRON, "K": SLAB}, ch=0.025, flat_bottom=True, bolts=0.07, drop_bottom=False)
    top = faces["T"]
    bmesh.ops.inset_region(P.bm, faces=[top], thickness=0.06, depth=0.0, use_even_offset=True)
    ext = bmesh.ops.extrude_discrete_faces(P.bm, faces=[top])["faces"][0]
    bmesh.ops.translate(P.bm, vec=V(0, 0, -(0.78 - FLOOR_Z)), verts=ext.verts)
    bmesh.ops.recalc_face_normals(P.bm, faces=P.bm.faces)
    ext[P.reg] = float(OXIDE)
    for e in ext.edges:
        for f in e.link_faces:
            if f is not ext:
                f[P.reg] = float(IRON)
    if hp:
        for f in list(P.bm.faces):
            if f.is_valid and f.normal.y > 0.95 and f[P.reg] == IRON and f.calc_area() > 0.03:
                P.panelize(f, 0.2)
    for side in (-1, 1):
        if (wear <= 60 and side < 0) or wear <= 25:
            for u in (0.18, 0.5, 0.82):
                quad = [side_point(side, u - 0.045, 0.04), side_point(side, u - 0.045, 0.96), side_point(side, u + 0.045, 0.96), side_point(side, u + 0.045, 0.04)]
                P.plate(quad, 0.03, IRON if wear > 25 else OXIDE, V(side, 0, 0.3), ch=0.0)
    return P


def rear_plate(hp, wear):
    P = Part("rear_plate", hp)
    quad = [rear_point(0.12, 0.1), rear_point(0.88, 0.1), rear_point(0.88, 0.94), rear_point(0.12, 0.94)]
    P.plate(quad, 0.03, SLAG, V(0, -1, 0.5), team=True, ch=0.014, roles={"B": IRON, "K": (SLAG, True), "L": SLAG, "R": SLAG, "F": SLAG}, panel=0.0)
    if wear == 25:
        n = (rear_point(1, 0.5) - rear_point(0, 0.5)).cross(rear_point(0.5, 1) - rear_point(0.5, 0))
        n = n if n.y < 0 else -n
        t = (rear_point(0.5, 1) - rear_point(0.5, 0)).normalized()
        P.rotate_axis(n, 6, rear_point(0.9, 0.9))
        P.shift(-t * 0.045 + n.normalized() * 0.012)
    if hp:
        top = [f for f in P.bm.faces if f.normal.y < -0.4 and f.calc_area() > 0.1]
        if top:
            P.cut_rect(top[0], 0.44, 0.56, 0.14, 0.86, 0.012, GLASS, 0.004)
    return P


def lime_bars(hp, wear):
    """Limewash chevron bars on the rear glacis and bumper: flat paint in the low poly, thin plates in the high."""
    P = Part("trim", hp)
    return P


def door(hp, side, wear):
    P = Part(f"door_{'L' if side < 0 else 'R'}", hp, (side * 0.35, -0.36, 0.78))
    quad = [side_point(side, 0.04, 0.02), side_point(side, 0.04, 0.97), side_point(side, 0.96, 0.97), side_point(side, 0.96, 0.02)]
    P.plate(quad, 0.028, SLAG, V(side, 0, 0.3), team=True, ch=0.012, roles={"B": IRON}, panel=0.0, bolts=0.07)
    if hp:
        for f in list(P.bm.faces):
            if f.is_valid and f.calc_area() > 0.1 and f[P.team] > 0.5 and f.normal.x * side > 0.3:
                cells = P.split_grid(f, [0, 0.18, 0.82, 1], [0, 0.12, 0.88, 1])
                P.recess([cells[(1, 1)]], 0.004, 0.004)
                P.recess([cells[(i, j)] for (i, j) in cells if (i, j) != (1, 1)], 0.0, 0.0)
    tangent = side_point(side, 0.5, 1.0) - side_point(side, 0.5, 0.0)
    normal = tangent.cross(V(0, 1, 0))
    if normal.x * side < 0:
        normal = -normal
    corner = side_point(side, 0.96, 0.97)
    if wear == 60 and side < 0:
        P.rotate_axis(normal, -5 * side, corner)
        P.shift(normal.normalized() * 0.012)
    if wear == 25 and side < 0:
        P.rotate_axis(normal, -12 * side, corner)
        P.shift(normal.normalized() * 0.018)
    return P


def lid(hp, wear):
    P = Part("lid", hp, (0.0, -0.085, 0.80))
    P.hexa(box_pts(-0.33, 0.33, -0.30, -0.085, 0.78, 0.825), SLAG, roles={"T": (SLAG, True)}, ch=0.02, flat_bottom=False, panel=0.22, bolts=0.06)
    if hp:
        P.cyl(V(-0.12, -0.19, 0.83), V(0.12, -0.19, 0.83), 0.011, segs=6, region=STEEL)
    if wear == 60:
        P.shift(V(0, -0.05, 0))
    if wear == 25:
        P.rotate("X", -16)
    return P


def cab(hp, wear):
    P = Part("cab", hp)
    body = rect_pts((-0.49, -0.16, 0.06, 0.48), 0.60, (-0.47, -0.18, 0.08, 0.38), 0.72)
    faces = P.hexa(body, SLAG, roles={"T": IRON, "L": SLAG, "F": SLAG}, ch=0.02, panel=0.0, bolts=0.0)
    if hp:
        f = faces["F"]
        cells = P.split_grid(f, [0, 0.10, 0.90, 1], [0, 0.42, 0.82, 1])
        P.recess([cells[(1, 1)]], 0.012, 0.008, GLASS)
        side = faces["L"]
        cells = P.split_grid(side, [0, 0.20, 0.52, 1], [0, 0.30, 0.78, 1])
        P.recess([cells[(1, 1)]], 0.01, 0.006, GLASS)
        P.cyl(V(-0.43, 0.095, 0.62), V(-0.43, 0.095, 0.71), 0.007, segs=6, region=STEEL)
        P.cyl(V(-0.43, 0.04, 0.62), V(-0.43, 0.04, 0.71), 0.007, segs=6, region=STEEL)
        for z in (0.635, 0.66, 0.685):
            P.cyl(V(-0.43, 0.04, z), V(-0.43, 0.095, z), 0.005, segs=6, region=STEEL)
    if wear == 0:
        P.shift(V(0, 0, -0.05))
        P.rotate("X", 4, V(-0.33, 0.25, 0.6))
    return P


def cab_roof(hp, wear):
    P = Part("cab_roof", hp, (-0.325, 0.22, 0.72))
    roof = rect_pts((-0.50, -0.15, 0.03, 0.40), 0.72, (-0.485, -0.165, 0.05, 0.37), 0.765)
    P.hexa(roof, SLAG, roles={"T": (SLAG, True), "L": (SLAG, True), "R": SLAG, "F": SLAG}, team=False, ch=0.018, flat_bottom=False, bolts=0.06)
    if hp:
        for f in list(P.bm.faces):
            if f.is_valid and f[P.team] > 0.5 and f.normal.z > 0.9 and f.calc_area() > 0.05:
                cells = P.split_grid(f, [0, 0.12, 0.88, 1], [0, 0.12, 0.88, 1])
                P.recess([cells[(1, 1)]], 0.004, 0.004)
    if wear == 60:
        P.rotate("X", -2.5)
    if wear == 25:
        P.rotate("X", 7)
        P.shift(V(0, 0, -0.025))
    if wear == 0:
        P.shift(V(0, 0, -0.09))
        P.rotate("X", 11)
        P.rotate("Y", -6)
    return P


def engine(hp, wear):
    P = Part("engine", hp)
    pod = rect_pts((0.16, 0.49, 0.04, 0.48), 0.60, (0.18, 0.48, 0.06, 0.45), 0.70)
    faces = P.hexa(pod, SLAG, roles={"T": IRON, "R": IRON, "F": IRON}, ch=0.02, panel=0.0, bolts=0.0)
    if hp:
        P.slots(faces["R"], 6, 0.012, GLASS, u=(0.15, 0.85), v=(0.15, 0.85))
        P.slots(faces["T"], 7, 0.012, GLASS, u=(0.15, 0.85), v=(0.12, 0.82))
        P.cyl(V(0.16, 0.30, 0.64), V(0.10, 0.45, 0.64), 0.014, segs=6, region=RUBBER)
        P.cyl(V(0.10, 0.45, 0.64), V(0.06, 0.58, 0.58), 0.014, segs=6, region=RUBBER)
    top = {100: 0.86, 60: 0.86, 25: 0.80, 0: 0.76}[wear]
    P.cyl(V(0.42, 0.10, 0.70), V(0.42, 0.10, top - 0.02), 0.032, segs=8, region=IRON)
    P.cyl(V(0.42, 0.10, top - 0.02), V(0.42, 0.10, top), 0.044, 0.04, segs=8, region=OXIDE)
    if hp:
        for z in (0.74, 0.78):
            P.cyl(V(0.42, 0.10, z), V(0.42, 0.10, z + 0.014), 0.038, segs=12, region=STEEL)
    if wear <= 25:
        P.rotate("Y", 9 if wear else 20, V(0.42, 0.10, 0.70))
    return P


def conveyor(hp, wear):
    P = Part("conveyor", hp)
    pts = [V(-0.12, -0.02, 0.66), V(0.12, -0.02, 0.66), V(0.12, 0.58, 0.60), V(-0.12, 0.58, 0.60),
           V(-0.12, -0.02, 0.81), V(0.12, -0.02, 0.81), V(0.12, 0.58, 0.70), V(-0.12, 0.58, 0.70)]
    P.hexa(pts, IRON, roles={"T": SLAG, "L": IRON, "R": IRON}, ch=0.02, bolts=0.06)
    if hp:
        for k in range(1, 6):
            y = -0.02 + k * 0.095
            z = lerp(0.81, 0.70, (y + 0.02) / 0.60)
            P.hexa(box_pts(-0.125, 0.125, y - 0.012, y + 0.012, z, z + 0.012), IRON, ch=0.004)
    return P


def intake(hp, wear):
    P = Part("intake", hp)
    beam = [V(-0.47, 0.56, 0.46), V(0.47, 0.56, 0.46), V(0.47, 0.68, 0.46), V(-0.47, 0.68, 0.46),
            V(-0.47, 0.56, 0.60), V(0.47, 0.56, 0.60), V(0.47, 0.64, 0.54), V(-0.47, 0.64, 0.54)]
    P.hexa(beam, SLAB, roles={"T": SLAB, "F": IRON, "B": OXIDE}, ch=0.025, flat_bottom=False, panel=0.2, bolts=0.07)
    for s in (-1, 1):
        x0, x1 = (0.40, 0.47) if s > 0 else (-0.47, -0.40)
        cheek = [V(x0, 0.56, 0.14), V(x1, 0.56, 0.14), V(x1, 0.78, 0.14), V(x0, 0.78, 0.14),
                 V(x0, 0.56, 0.50), V(x1, 0.56, 0.50), V(x1, 0.78, 0.36), V(x0, 0.78, 0.36)]
        P.hexa(cheek, IRON, roles={"L": SLAG, "R": SLAG}, ch=0.0, bolts=0.06)
    lipp = [V(-0.40, 0.56, 0.08), V(0.40, 0.56, 0.08), V(0.40, 0.80, 0.05), V(-0.40, 0.80, 0.05),
            V(-0.40, 0.56, 0.16), V(0.40, 0.56, 0.16), V(0.40, 0.80, 0.10), V(-0.40, 0.80, 0.10)]
    P.hexa(lipp, STEEL, roles={"T": IRON, "B": IRON}, ch=0.0, flat_bottom=False)
    P.hexa(box_pts(-0.40, 0.40, 0.745, 0.80, 0.17, 0.235), IRON, ch=0.0, flat_bottom=False)
    for k, x in enumerate((-0.30, -0.15, 0.0, 0.15, 0.30)):
        if (wear == 25 and k == 3) or (wear == 0 and k in (1, 3)):
            continue
        tilt = 0.05 if (wear == 60 and k == 1) else 0.0
        P.cyl(V(x, 0.60, 0.58), V(x + tilt, 0.775, 0.235), 0.027, segs=4, region=IRON, rot=math.pi / 4)
    return P


def drum(hp, wear):
    P = Part("drum", hp, (0.0, 0.64, 0.27))
    P.cyl(V(-0.40, 0.64, 0.27), V(0.40, 0.64, 0.27), 0.085, segs=8 if not hp else 24, region=IRON)
    if hp:
        for k in range(10):
            x = -0.36 + k * 0.08
            for a in range(8):
                ang = a * math.pi / 4 + (0.2 if k % 2 else 0.0)
                p0 = V(x, 0.64 + 0.085 * math.cos(ang), 0.27 + 0.085 * math.sin(ang))
                P.cyl(p0, p0 + V(0, 0.03 * math.cos(ang), 0.03 * math.sin(ang)), 0.014, 0.008, 6, STEEL)
    return P


def skirt(hp, side, wear):
    P = Part(f"skirt_{'L' if side < 0 else 'R'}", hp, (side * 0.49, 0.68, 0.30))
    x0, x1 = (0.470, 0.505) if side > 0 else (-0.505, -0.470)
    P.hexa(box_pts(x0, x1, 0.58, 0.77, 0.05, 0.34), RUBBER, ch=0.0)
    if wear == 0 and side > 0:
        P.rotate("Y", -6, V(0.49, 0.68, 0.31))
    return P


def debris(hp, wear):
    P = Part("debris", hp)
    P.hexa([V(0.34, -0.14, 0.0), V(0.54, -0.10, 0.0), V(0.54, 0.16, 0.0), V(0.34, 0.12, 0.0),
            V(0.34, -0.14, 0.03), V(0.54, -0.10, 0.03), V(0.54, 0.16, 0.05), V(0.34, 0.12, 0.03)], SLAG, ch=0.01, flat_bottom=True)
    return P


def mound(P, cx, cy, rx, ry, z_edge, z_top, segs, rings, seed, region=ORE):
    bm = P.bm
    apex = bm.verts.new((cx, cy, z_top))
    layers = []
    for k in range(1, rings + 1):
        t = k / rings
        ring = []
        for s in range(segs):
            ang = 2 * math.pi * (s + 0.3 * k) / segs
            jit = 1 + 0.10 * (hsh(seed, k, s) - 0.5)
            z = lerp(z_top, z_edge, t ** 1.4) + 0.012 * (hsh(seed + 1, k, s) - 0.5) * (1 if k < rings else 0)
            ring.append(bm.verts.new((cx + rx * t * jit * math.cos(ang), cy + ry * t * jit * math.sin(ang), z)))
        layers.append(ring)
    fs = []
    first = layers[0]
    for s in range(segs):
        fs.append(P.face([apex, first[s], first[(s + 1) % segs]], region))
    for a, b in zip(layers, layers[1:]):
        for s in range(segs):
            s2 = (s + 1) % segs
            fs.append(P.face([a[s], b[s], b[s2], a[s2]], region))
    fs.append(P.face(layers[-1][::-1], region))
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    return fs


def load_stage(hp, stage):
    """stage 50 or 100: ore heap in the hopper mouth plus the sight-glass fill bar on the rear glacis."""
    P = Part(f"load_{stage}", hp, (0.0, -0.36, FLOOR_Z))
    top = {50: 0.795, 100: 0.89}[stage]
    segs, rings = (24, 6) if hp else (8, 2)
    fs = mound(P, 0.0, -0.36, 0.29, 0.20, 0.70 if stage == 50 else 0.74, top, segs, rings, stage)
    if hp:
        n = 190 if stage == 100 else 120
        faces = [f for f in fs if f.normal.z > 0.3]
        for k in range(n):
            f = faces[int(hsh(stage, k, 1.0) * len(faces)) % len(faces)]
            c = f.calc_center_median() + V(0.01 * (hsh(k, 2, 3) - 0.5), 0.01 * (hsh(k, 4, 5) - 0.5), 0)
            axis = (f.normal + V(0.9 * (hsh(k, 6, 7) - 0.5), 0.9 * (hsh(k, 8, 9) - 0.5), 0)).normalized()
            ln = 0.03 + 0.045 * hsh(k, 10, 11)
            P.cyl(c - axis * 0.012, c + axis * ln, 0.016 + 0.012 * hsh(k, 12, 13), 0.003, 6, ORE, rot=hsh(k, 1, 1))
    v1 = 0.30 if stage == 50 else 0.84
    quad = [rear_point(0.45, 0.16), rear_point(0.55, 0.16), rear_point(0.55, v1), rear_point(0.45, v1)]
    if not hp:
        P.plate(quad, 0.042, GAUGE, V(0, -1, 0.5), ch=0.0)
    return P


def build(hp, wear):
    """Return (list of Part, dict of anchor name -> position) for wear in 100/60/25/0 (0 = wreck)."""
    parts = [chassis(hp, wear), deck(hp, wear), hopper(hp, wear), rear_plate(hp, wear), lid(hp, wear) if wear else None,
             cab(hp, wear), cab_roof(hp, wear), engine(hp, wear), conveyor(hp, wear), intake(hp, wear), drum(hp, wear)]
    for s, tag in ((-1, "L"), (1, "R")):
        if wear > 0:
            if not (wear == 25 and s > 0):
                parts.append(door(hp, s, wear))
        parts.append(skirt(hp, s, wear))
    if wear == 0:
        parts.append(debris(hp, wear))
    for s, st in ((-1, "L"), (1, "R")):
        for y, fb in zip(WHEEL_YS, ("F", "B")):
            tag = f"{fb}{st}"
            w = wheel(hp, s, y, wear, tag)
            if wear == 0 and tag == "BR":
                w.transform(Matrix.Diagonal((1, 1, 0.8, 1)))
            parts.append(w)
            gone = (wear <= 60 and tag == "BL") or (wear <= 25 and tag != "BR") or (wear == 0 and tag != "BL")
            if not gone:
                f = fender_plate(hp, s, y, wear, tag)
                parts.append(f)
    for stage in (50, 100):
        if wear:
            parts.append(load_stage(hp, stage))
    parts = [p for p in parts if p is not None]
    for i, p in enumerate(parts):
        p.finish(i)
    anchors = {"anchor_intake_dust": V(0.0, 0.82, 0.10), "anchor_exhaust": V(0.42, 0.10, 0.88 if wear > 25 else 0.82)}
    if wear == 25:
        anchors.update(smoke_engine=V(0.33, 0.26, 0.72), smoke_hopper=V(-0.25, -0.40, 0.80), smoke_cab=V(-0.33, 0.22, 0.78))
    if wear == 0:
        anchors.update(smoke_engine=V(0.33, 0.26, 0.72), smoke_cab=V(-0.33, 0.22, 0.70))
    return parts, anchors
