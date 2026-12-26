import { describe, expect, it } from "vitest";
import {
  NEUTRAL_OWNER,
  STRUCTURE_KINDS,
  UNIT_KINDS,
  boundingBox,
  meshSpec,
  ownerColor,
  type MeshKind,
} from "../../src/render/meshes";

const ALL_KINDS: readonly MeshKind[] = [...UNIT_KINDS, ...STRUCTURE_KINDS];

describe("kind lists", () => {
  it("covers every required kind", () => {
    expect([...UNIT_KINDS]).toEqual(["infantry", "buggy", "tank", "artillery", "lifter", "wyrm"]);
    expect([...STRUCTURE_KINDS]).toEqual([
      "power",
      "refinery",
      "barracks",
      "factory",
      "turret",
      "yard",
    ]);
  });
});

describe("meshSpec", () => {
  it.each(ALL_KINDS)("%s is well formed", (kind) => {
    const spec = meshSpec(kind);
    expect(spec.positions).toBeInstanceOf(Float32Array);
    expect(spec.indices).toBeInstanceOf(Uint16Array);
    expect(spec.normals).toBeInstanceOf(Float32Array);
    expect(spec.positions.length).toBeGreaterThan(0);
    expect(spec.positions.length % 3).toBe(0);
    expect(spec.indices.length % 3).toBe(0);
    expect(spec.normals).toHaveLength(spec.positions.length);
    const vertexCount = spec.positions.length / 3;
    for (const index of spec.indices) expect(index).toBeLessThan(vertexCount);
  });

  it.each(ALL_KINDS)("%s normals are unit length", (kind) => {
    const { normals } = meshSpec(kind);
    for (let i = 0; i < normals.length; i += 3) {
      const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
      expect(length).toBeCloseTo(1, 5);
    }
  });

  it.each(ALL_KINDS)("%s triangles are non-degenerate and wind along their normals", (kind) => {
    const { positions, indices, normals } = meshSpec(kind);
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]].map((i) => i * 3);
      const e1 = [0, 1, 2].map((k) => positions[b + k] - positions[a + k]);
      const e2 = [0, 1, 2].map((k) => positions[c + k] - positions[a + k]);
      const cross = [
        e1[1] * e2[2] - e1[2] * e2[1],
        e1[2] * e2[0] - e1[0] * e2[2],
        e1[0] * e2[1] - e1[1] * e2[0],
      ];
      const alignment = [0, 1, 2].reduce((sum, k) => sum + cross[k] * normals[a + k], 0);
      expect(alignment).toBeGreaterThan(1e-6);
    }
  });

  it.each(ALL_KINDS)("%s stands on the ground plane", (kind) => {
    expect(boundingBox(meshSpec(kind).positions).min[1]).toBeCloseTo(0, 5);
  });

  it("gives every kind a distinct silhouette", () => {
    const signatures = ALL_KINDS.map((kind) => {
      const { min, max } = boundingBox(meshSpec(kind).positions);
      return [0, 1, 2].map((axis) => (max[axis] - min[axis]).toFixed(3)).join("x");
    });
    expect(new Set(signatures).size).toBe(ALL_KINDS.length);
  });

  it("is deterministic", () => {
    expect(meshSpec("tank")).toEqual(meshSpec("tank"));
  });

  it("sizes structures to the requested footprint", () => {
    for (const kind of STRUCTURE_KINDS) {
      const { min, max } = boundingBox(meshSpec(kind, { width: 3, depth: 2 }).positions);
      expect(max[0] - min[0]).toBeCloseTo(3, 5);
      expect(max[2] - min[2]).toBeCloseTo(2, 5);
    }
  });

  it("ignores the footprint for units", () => {
    expect(meshSpec("buggy", { width: 4, depth: 4 })).toEqual(meshSpec("buggy"));
  });

  it("changes the structure when the footprint changes", () => {
    const small = boundingBox(meshSpec("yard", { width: 2, depth: 2 }).positions);
    const large = boundingBox(meshSpec("yard", { width: 4, depth: 4 }).positions);
    expect(large.max[0]).toBeGreaterThan(small.max[0]);
  });
});

describe("boundingBox", () => {
  it("finds the extremes", () => {
    const box = boundingBox(new Float32Array([1, -2, 3, -4, 5, 0]));
    expect(box.min).toEqual([-4, -2, 0]);
    expect(box.max).toEqual([1, 5, 3]);
  });
});

describe("ownerColor", () => {
  it("is distinct for each faction and neutral", () => {
    const colors = [0, 1, NEUTRAL_OWNER].map((owner) => ownerColor(owner).join(","));
    expect(new Set(colors).size).toBe(3);
  });

  it("returns channels in 0..1", () => {
    for (const owner of [0, 1, NEUTRAL_OWNER]) {
      for (const channel of ownerColor(owner)) {
        expect(channel).toBeGreaterThanOrEqual(0);
        expect(channel).toBeLessThanOrEqual(1);
      }
    }
  });

  it("treats any negative owner as neutral", () => {
    expect(ownerColor(-5)).toEqual(ownerColor(NEUTRAL_OWNER));
  });
});
