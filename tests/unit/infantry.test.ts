import { describe, expect, it } from "vitest";
import { VERTICES_PER_BOX, meshSpec } from "../../src/render/meshes";
import { WALK_FRAME_COUNT, bakeWalkCycle, frameAt } from "../../src/render/infantry";

const base = meshSpec("infantry").positions;
const VERTEX_COUNT = base.length / 3;
const TORSO_AND_HEAD_VERTICES = 48;

function distance(a: Float32Array, b: Float32Array, vertex: number): number {
  const i = vertex * 3;
  return Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]);
}

function maxDistance(a: Float32Array, b: Float32Array): number {
  let max = 0;
  for (let v = 0; v < VERTEX_COUNT; v++) max = Math.max(max, distance(a, b, v));
  return max;
}

function frameOf(frames: readonly Float32Array[], index: number): Float32Array {
  const frame = frames[index];
  return frame;
}

function largestConsecutiveStep(frames: readonly Float32Array[]): number {
  let largest = 0;
  for (let i = 1; i < frames.length; i++) {
    largest = Math.max(largest, maxDistance(frameOf(frames, i - 1), frameOf(frames, i)));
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
    expect(maxDistance(frameOf(frames, 0), base)).toBeLessThan(1e-5);
  });

  it("wraps smoothly from the last frame to the first", () => {
    const wrap = maxDistance(frameOf(frames, 7), frameOf(frames, 0));
    expect(wrap).toBeGreaterThan(0);
    expect(wrap).toBeLessThanOrEqual(largestConsecutiveStep(frames) + 1e-6);
    expect(wrap).toBeLessThan(0.2);
  });

  it("moves limbs noticeably", () => {
    expect(Math.max(...peakMovePerVertex(frames))).toBeGreaterThan(0.1);
  });

  it("moves every limb vertex and neither torso nor head", () => {
    const peaks = peakMovePerVertex(frames);
    const limbVertices = 4 * VERTICES_PER_BOX;
    for (const peak of peaks.slice(0, limbVertices)) expect(peak).toBeGreaterThan(0.001);
    const fixed = peaks.slice(limbVertices);
    expect(fixed).toHaveLength(TORSO_AND_HEAD_VERTICES);
    for (const peak of fixed) expect(peak).toBeLessThan(1e-5);
  });

  it("pivots every limb at its top so the free end swings furthest", () => {
    const quarter = frameOf(frames, 2);
    for (let limb = 0; limb < 4; limb++) {
      const vertices = Array.from(
        { length: VERTICES_PER_BOX },
        (_, v) => limb * VERTICES_PER_BOX + v,
      );
      const ys = vertices.map((v) => base[v * 3 + 1]);
      const top = vertices.filter((v) => base[v * 3 + 1] === Math.max(...ys));
      const bottom = vertices.filter((v) => base[v * 3 + 1] === Math.min(...ys));
      const topMove = Math.max(...top.map((v) => distance(quarter, base, v)));
      const bottomMove = Math.min(...bottom.map((v) => distance(quarter, base, v)));
      expect(bottomMove).toBeGreaterThan(topMove);
    }
  });

  it("completes a full cycle: halfway is neutral and opposite quarters mirror", () => {
    expect(maxDistance(frameOf(frames, 4), base)).toBeLessThan(1e-5);
    const first = frameOf(frames, 2);
    const second = frameOf(frames, 6);
    for (let i = 2; i < base.length; i += 3) {
      const swingOut = first[i] - base[i];
      if (Math.abs(swingOut) > 0.01)
        expect(Math.sign(second[i] - base[i])).toBe(-Math.sign(swingOut));
    }
  });

  it("is deterministic", () => {
    expect(bakeWalkCycle(8)).toEqual(frames);
  });

  it("swings limbs in opposite directions", () => {
    const quarter = frameOf(frames, 2);
    const signs = new Set<number>();
    for (let v = 0; v < VERTEX_COUNT; v++) {
      const dz = quarter[v * 3 + 2] - base[v * 3 + 2];
      if (Math.abs(dz) > 0.01) signs.add(Math.sign(dz));
    }
    expect([...signs].sort((a, b) => a - b)).toEqual([-1, 1]);
  });

  it("rejects fewer than two frames", () => {
    expect(() => bakeWalkCycle(1)).toThrow();
  });
});

describe("frameAt", () => {
  it("is deterministic", () => {
    expect(frameAt(37, 3)).toBe(frameAt(37, 3));
  });

  it("stays on frame 0 when stationary", () => {
    expect(frameAt(100, 0)).toBe(0);
  });

  it("advances with ticks and wraps", () => {
    expect(frameAt(0, 4)).toBe(0);
    expect(frameAt(1, 4)).toBe(1);
    expect(frameAt(WALK_FRAME_COUNT, 4)).toBe(0);
    expect(frameAt(WALK_FRAME_COUNT + 3, 4)).toBe(3);
  });

  it("advances faster at higher speed", () => {
    expect(frameAt(1, 8)).toBe(2);
    expect(frameAt(2, 2)).toBe(1);
  });

  it("honours a custom frame count", () => {
    expect(frameAt(5, 4, 5)).toBe(0);
    expect(frameAt(7, 4, 5)).toBe(2);
  });

  it("always yields an integer frame in range", () => {
    for (let tick = 0; tick < 200; tick++) {
      const frame = frameAt(tick, 3);
      expect(Number.isInteger(frame)).toBe(true);
      expect(frame).toBeGreaterThanOrEqual(0);
      expect(frame).toBeLessThan(WALK_FRAME_COUNT);
    }
  });
});
