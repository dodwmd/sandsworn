import { describe, expect, it } from "vitest";
import {
  INFANTRY_LIMBS,
  VERTICES_PER_BOX,
  meshSpec,
  type InfantryLimb,
} from "../../src/render/meshes";
import {
  WALK_FRAME_COUNT,
  bakeWalkCycle,
  bakeWalkNormals,
  frameAt,
} from "../../src/render/infantry";

const base = meshSpec("infantry").positions;
const VERTEX_COUNT = base.length / 3;
const LIMB_VERTEX_COUNT = INFANTRY_LIMBS.length * VERTICES_PER_BOX;
const QUARTER_FRAME = 2;

function distance(a: Float32Array, b: Float32Array, vertex: number): number {
  const i = vertex * 3;
  return Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]);
}

function maxDistance(a: Float32Array, b: Float32Array): number {
  let max = 0;
  for (let v = 0; v < VERTEX_COUNT; v++) max = Math.max(max, distance(a, b, v));
  return max;
}

function largestConsecutiveStep(frames: readonly Float32Array[]): number {
  let largest = 0;
  for (let i = 1; i < frames.length; i++) {
    largest = Math.max(largest, maxDistance(frames[i - 1], frames[i]));
  }
  return largest;
}

function peakMovePerVertex(frames: readonly Float32Array[]): number[] {
  const peaks: number[] = [];
  for (let v = 0; v < VERTEX_COUNT; v++) {
    peaks.push(Math.max(...frames.map((frame) => distance(frame, base, v))));
  }
  return peaks;
}

function limbVertices(limb: InfantryLimb): number[] {
  return Array.from({ length: VERTICES_PER_BOX }, (_, v) => limb.firstVertex + v);
}

function baseY(vertex: number): number {
  return base[vertex * 3 + 1];
}

function topVertices(limb: InfantryLimb): number[] {
  return limbVertices(limb).filter((v) => Math.abs(baseY(v) - limb.pivotHeight) < 1e-5);
}

function bottomVertices(limb: InfantryLimb): number[] {
  const lowest = Math.min(...limbVertices(limb).map(baseY));
  return limbVertices(limb).filter((v) => baseY(v) === lowest);
}

function lowestDz(frame: Float32Array, limb: InfantryLimb): number {
  const v = bottomVertices(limb)[0];
  return frame[v * 3 + 2] - base[v * 3 + 2];
}

function limbAt(role: InfantryLimb["role"], side: InfantryLimb["side"]): InfantryLimb {
  const limb = INFANTRY_LIMBS.find((l) => l.role === role && l.side === side);
  if (!limb) throw new Error("missing limb");
  return limb;
}

function vertexSeparation(frame: Float32Array, a: number, b: number): number {
  return Math.hypot(
    frame[a * 3] - frame[b * 3],
    frame[a * 3 + 1] - frame[b * 3 + 1],
    frame[a * 3 + 2] - frame[b * 3 + 2],
  );
}

function centroid(positions: Float32Array, vertices: readonly number[]): number[] {
  return [0, 1, 2].map(
    (axis) => vertices.reduce((sum, v) => sum + positions[v * 3 + axis], 0) / vertices.length,
  );
}

function vertexPairs(vertices: readonly number[]): [number, number][] {
  return vertices.flatMap((a, i) => vertices.slice(i + 1).map((b): [number, number] => [a, b]));
}

describe("infantry limb descriptors", () => {
  it("has two legs and two arms, one per side", () => {
    expect(INFANTRY_LIMBS).toHaveLength(4);
    for (const role of ["leg", "arm"] as const) {
      expect([-1, 1].map((side) => limbAt(role, side as 1 | -1).role)).toEqual([role, role]);
    }
  });

  it("takes each pivot from the limb's top and each first vertex from its box order", () => {
    INFANTRY_LIMBS.forEach((limb, index) => {
      expect(limb.firstVertex).toBe(index * VERTICES_PER_BOX);
      const ys = limbVertices(limb).map(baseY);
      expect(limb.pivotHeight).toBeCloseTo(Math.max(...ys), 6);
    });
  });
});

describe("bakeWalkCycle", () => {
  const frames = bakeWalkCycle(8);

  it("returns the requested number of frames matching the base mesh", () => {
    expect(frames).toHaveLength(8);
    for (const frame of frames) {
      expect(frame).toBeInstanceOf(Float32Array);
      expect(frame).toHaveLength(base.length);
    }
  });

  it("frame 0 is the neutral pose", () => {
    expect(maxDistance(frames[0], base)).toBeLessThan(1e-5);
  });

  it("wraps smoothly from the last frame to the first", () => {
    const wrap = maxDistance(frames[7], frames[0]);
    expect(wrap).toBeGreaterThan(0);
    expect(wrap).toBeLessThanOrEqual(largestConsecutiveStep(frames) + 1e-6);
    expect(wrap).toBeLessThan(0.2);
  });

  it("moves limbs noticeably", () => {
    expect(Math.max(...peakMovePerVertex(frames))).toBeGreaterThan(0.1);
  });

  it("moves limb vertices except those at the pivot, and neither torso nor head", () => {
    const peaks = peakMovePerVertex(frames);
    const pivotVertices = new Set(INFANTRY_LIMBS.flatMap(topVertices));
    peaks.slice(0, LIMB_VERTEX_COUNT).forEach((peak, v) => {
      if (!pivotVertices.has(v)) expect(peak).toBeGreaterThan(0.001);
    });
    const fixed = peaks.slice(LIMB_VERTEX_COUNT);
    expect(fixed.length).toBeGreaterThan(0);
    for (const peak of fixed) expect(peak).toBeLessThan(1e-5);
  });

  it("keeps the centre of every limb's top face on the pivot axis in every frame", () => {
    for (const limb of INFANTRY_LIMBS) {
      const top = topVertices(limb);
      expect(top.length).toBeGreaterThan(0);
      const baseCentre = centroid(base, top);
      for (const frame of frames) {
        centroid(frame, top).forEach((value, axis) => {
          expect(Math.abs(value - baseCentre[axis])).toBeLessThan(1e-5);
        });
      }
    }
  });

  it("swings the free end of every limb further than its pivot end", () => {
    const quarter = frames[QUARTER_FRAME];
    for (const limb of INFANTRY_LIMBS) {
      const topMove = Math.max(...topVertices(limb).map((v) => distance(quarter, base, v)));
      const bottomMove = Math.min(...bottomVertices(limb).map((v) => distance(quarter, base, v)));
      expect(bottomMove).toBeGreaterThan(topMove);
    }
  });

  it("moves each limb rigidly in every frame", () => {
    for (const limb of INFANTRY_LIMBS) {
      const pairs = vertexPairs(limbVertices(limb));
      for (const frame of frames) {
        for (const [a, b] of pairs) {
          expect(vertexSeparation(frame, a, b)).toBeCloseTo(vertexSeparation(base, a, b), 4);
        }
      }
    }
  });

  it("completes a full cycle: halfway is neutral and opposite quarters mirror", () => {
    expect(maxDistance(frames[4], base)).toBeLessThan(1e-5);
    for (let i = 2; i < base.length; i += 3) {
      const swingOut = frames[2][i] - base[i];
      if (Math.abs(swingOut) > 0.01)
        expect(Math.sign(frames[6][i] - base[i])).toBe(-Math.sign(swingOut));
    }
  });

  it("is deterministic", () => {
    expect(bakeWalkCycle(8)).toEqual(frames);
  });

  it("swings the two legs in antiphase", () => {
    const quarter = frames[QUARTER_FRAME];
    const left = lowestDz(quarter, limbAt("leg", -1));
    const right = lowestDz(quarter, limbAt("leg", 1));
    expect(Math.abs(left)).toBeGreaterThan(0.05);
    expect(Math.sign(left)).toBe(-Math.sign(right));
  });

  it("swings the two arms in antiphase", () => {
    const quarter = frames[QUARTER_FRAME];
    const left = lowestDz(quarter, limbAt("arm", -1));
    const right = lowestDz(quarter, limbAt("arm", 1));
    expect(Math.abs(left)).toBeGreaterThan(0.05);
    expect(Math.sign(left)).toBe(-Math.sign(right));
  });

  it("swings each arm opposite its own-side leg", () => {
    const quarter = frames[QUARTER_FRAME];
    for (const side of [-1, 1] as const) {
      const arm = lowestDz(quarter, limbAt("arm", side));
      const leg = lowestDz(quarter, limbAt("leg", side));
      expect(Math.sign(arm)).toBe(-Math.sign(leg));
    }
  });

  it("rejects fewer than two frames", () => {
    expect(() => bakeWalkCycle(1)).toThrow("a walk cycle needs at least two frames");
  });

  it("rejects a non-integer frame count", () => {
    expect(() => bakeWalkCycle(2.5)).toThrow("a walk cycle needs at least two frames");
    expect(() => bakeWalkNormals(2.5)).toThrow("a walk cycle needs at least two frames");
  });
});

describe("bakeWalkNormals", () => {
  const normals = bakeWalkNormals(8);
  const baseNormals = meshSpec("infantry").normals;
  const swingAngle = (frame: number, limb: InfantryLimb): number =>
    Math.sin((2 * Math.PI * frame) / 8) * 0.5 * (limb.role === "leg" ? -limb.side : limb.side);

  it("returns one normal set per frame matching the base normals", () => {
    expect(normals).toHaveLength(8);
    for (const frame of normals) expect(frame).toHaveLength(baseNormals.length);
  });

  it("frame 0 equals the base normals", () => {
    for (let i = 0; i < baseNormals.length; i++)
      expect(normals[0][i]).toBeCloseTo(baseNormals[i], 5);
  });

  it("keeps every normal unit length", () => {
    for (const frame of normals) {
      for (let v = 0; v < VERTEX_COUNT; v++) {
        const length = Math.hypot(frame[v * 3], frame[v * 3 + 1], frame[v * 3 + 2]);
        expect(length).toBeCloseTo(1, 4);
      }
    }
  });

  it("rotates limb normals with the limb and leaves the body fixed", () => {
    const frame = QUARTER_FRAME;
    for (const limb of INFANTRY_LIMBS) {
      const angle = swingAngle(frame, limb);
      for (const v of limbVertices(limb)) {
        const [, ny, nz] = [0, 1, 2].map((a) => baseNormals[v * 3 + a]);
        expect(normals[frame][v * 3 + 1]).toBeCloseTo(
          ny * Math.cos(angle) - nz * Math.sin(angle),
          5,
        );
        expect(normals[frame][v * 3 + 2]).toBeCloseTo(
          ny * Math.sin(angle) + nz * Math.cos(angle),
          5,
        );
      }
    }
    for (let i = LIMB_VERTEX_COUNT * 3; i < baseNormals.length; i++) {
      expect(normals[frame][i]).toBe(baseNormals[i]);
    }
  });

  it("actually turns some limb normals", () => {
    const turned = limbVertices(INFANTRY_LIMBS[0]).some(
      (v) => Math.abs(normals[QUARTER_FRAME][v * 3 + 2] - baseNormals[v * 3 + 2]) > 0.1,
    );
    expect(turned).toBe(true);
  });
});

describe("frameAt", () => {
  const REALISTIC_TILES_PER_TICK = 0.05;

  it("is deterministic", () => {
    expect(frameAt(37, 0.3)).toBe(frameAt(37, 0.3));
  });

  it.each([0, -1, 1.5, Number.NaN])("rejects frame count %s", (count) => {
    expect(() => frameAt(5, 0.5, count)).toThrow("frameCount must be a positive integer");
  });

  it("stays on frame 0 when stationary", () => {
    expect(frameAt(100, 0)).toBe(0);
  });

  it("animates at a realistic walking speed in tiles per tick", () => {
    expect(frameAt(0, REALISTIC_TILES_PER_TICK)).toBe(0);
    expect(frameAt(10, REALISTIC_TILES_PER_TICK)).toBe(4);
    const seen = new Set<number>();
    for (let tick = 0; tick < 40; tick++) seen.add(frameAt(tick, REALISTIC_TILES_PER_TICK));
    expect(seen.size).toBe(WALK_FRAME_COUNT);
  });

  it("floors fractional progress rather than rounding", () => {
    expect(frameAt(4, REALISTIC_TILES_PER_TICK)).toBe(1);
  });

  it("wraps at the frame count", () => {
    expect(frameAt(20, REALISTIC_TILES_PER_TICK)).toBe(0);
    expect(frameAt(30, REALISTIC_TILES_PER_TICK)).toBe(4);
  });

  it("advances faster at higher speed", () => {
    expect(frameAt(1, 0.5)).toBe(4);
    expect(frameAt(1, 0.25)).toBe(2);
  });

  it("honours a custom frame count", () => {
    expect(frameAt(7, 0.5, 5)).toBe(3);
  });

  it("clamps negative ticks and speeds to frame 0", () => {
    expect(frameAt(-10, 0.5)).toBe(0);
    expect(frameAt(10, -0.5)).toBe(0);
  });

  it("always yields an integer frame in range", () => {
    for (let tick = 0; tick < 200; tick++) {
      const frame = frameAt(tick, 0.07);
      expect(Number.isInteger(frame)).toBe(true);
      expect(frame).toBeGreaterThanOrEqual(0);
      expect(frame).toBeLessThan(WALK_FRAME_COUNT);
    }
  });
});
