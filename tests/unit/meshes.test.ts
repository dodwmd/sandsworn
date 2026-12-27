import { describe, expect, it } from "vitest";
import { STRUCTURE_MESH_KINDS, UNIT_MESH_KINDS } from "../../src/data/meshKinds";
import {
  FACTION_PALETTE,
  NEUTRAL_COLOR,
  NEUTRAL_OWNER,
  VERTICES_PER_BOX,
  boundingBox,
  meshSpec,
  ownerColor,
  type MeshKind,
} from "../../src/render/meshes";
import { buildTerrainGeometry } from "../../src/render/terrainData";

const ALL_KINDS: readonly MeshKind[] = [...UNIT_MESH_KINDS, ...STRUCTURE_MESH_KINDS];

describe("kind lists", () => {
  it("covers every required kind", () => {
    expect([...UNIT_MESH_KINDS]).toEqual([
      "infantry",
      "buggy",
      "tank",
      "artillery",
      "harvester",
      "lifter",
      "wyrm",
    ]);
    expect([...STRUCTURE_MESH_KINDS]).toEqual([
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

  it.each(ALL_KINDS)(
    "%s triangles are non-degenerate and wind clockwise about their normals",
    (kind) => {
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
        expect(alignment).toBeLessThan(-1e-6);
      }
    },
  );

  it("winds top faces the same way as the terrain tiles so both face the camera", () => {
    const terrain = buildTerrainGeometry(1, 1, new Uint8Array(1), new Uint8Array(1));
    const spec = meshSpec("tank");
    const topY = (positions: ArrayLike<number>, indices: ArrayLike<number>, t: number): number => {
      const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]].map((i) => i * 3);
      const e1 = [positions[b] - positions[a], positions[b + 2] - positions[a + 2]];
      const e2 = [positions[c] - positions[a], positions[c + 2] - positions[a + 2]];
      return Math.sign(e1[1] * e2[0] - e1[0] * e2[1]);
    };
    const topTriangle = Array.from({ length: spec.indices.length / 3 }, (_, i) => i * 3).find(
      (t) => spec.normals[spec.indices[t] * 3 + 1] === 1,
    );
    expect(topTriangle).toBeDefined();
    expect(topY(spec.positions, spec.indices, topTriangle ?? 0)).toBe(
      topY(terrain.positions, terrain.indices, 0),
    );
  });

  it.each(ALL_KINDS)("%s stands on the ground plane", (kind) => {
    expect(boundingBox(meshSpec(kind).positions).min[1]).toBeCloseTo(0, 5);
  });

  it.each(ALL_KINDS)("%s references every vertex", (kind) => {
    const { positions, indices } = meshSpec(kind);
    const referenced = new Set(indices);
    expect(referenced.size).toBe(positions.length / 3);
  });

  it.each(ALL_KINDS)("%s splits each quad along its diagonal", (kind) => {
    const { positions, indices } = meshSpec(kind);
    for (let t = 0; t < indices.length; t += 6) {
      const shared = indices.slice(t, t + 3).filter((i) => indices.slice(t + 3, t + 6).includes(i));
      expect(shared).toHaveLength(2);
      const side = separation(positions, indices[t], indices[t + 2]);
      const otherSide = separation(positions, indices[t + 2], indices[t + 1]);
      expect(separation(positions, shared[0], shared[1])).toBeCloseTo(
        Math.hypot(side, otherSide),
        5,
      );
    }
  });

  it.each(ALL_KINDS)("%s triangle area equals the box surface area", (kind) => {
    const { positions, indices } = meshSpec(kind);
    const boxCount = positions.length / 3 / VERTICES_PER_BOX;
    for (let box = 0; box < boxCount; box++) {
      const chunk = positions.slice(box * VERTICES_PER_BOX * 3, (box + 1) * VERTICES_PER_BOX * 3);
      const { min, max } = boundingBox(chunk);
      const [dx, dy, dz] = [0, 1, 2].map((k) => max[k] - min[k]);
      const trianglesInBox = indices.filter(
        (_, n) => Math.floor(indices[n] / VERTICES_PER_BOX) === box,
      );
      expect(triangleArea(positions, Array.from(trianglesInBox))).toBeCloseTo(
        2 * (dx * dy + dy * dz + dz * dx),
        4,
      );
    }
  });

  it.each(ALL_KINDS)("%s faces sit on the outward side of their box", (kind) => {
    const { positions, normals } = meshSpec(kind);
    const boxCount = positions.length / 3 / VERTICES_PER_BOX;
    for (let box = 0; box < boxCount; box++) {
      const first = box * VERTICES_PER_BOX;
      const { min, max } = boundingBox(positions.slice(first * 3, (first + VERTICES_PER_BOX) * 3));
      const centre = [0, 1, 2].map((k) => (min[k] + max[k]) / 2);
      for (let quad = first; quad < first + VERTICES_PER_BOX; quad += 4) {
        expect(outwardOffset(positions, normals, quad, centre)).toBeGreaterThan(0);
      }
    }
  });

  it("keeps wyrm segments contiguous along the body", () => {
    const { positions } = meshSpec("wyrm");
    const ranges = [0, 1, 2].map((box) => {
      const chunk = positions.slice(box * VERTICES_PER_BOX * 3, (box + 1) * VERTICES_PER_BOX * 3);
      const { min, max } = boundingBox(chunk);
      return [min[2], max[2]];
    });
    expect(ranges[0][1]).toBeCloseTo(ranges[1][0], 5);
    expect(ranges[1][1]).toBeCloseTo(ranges[2][0], 5);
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
    for (const kind of STRUCTURE_MESH_KINDS) {
      const { min, max } = boundingBox(meshSpec(kind, { w: 3, h: 2 }).positions);
      expect(max[0] - min[0]).toBeCloseTo(3, 5);
      expect(max[2] - min[2]).toBeCloseTo(2, 5);
    }
  });

  it("ignores the footprint for units", () => {
    expect(meshSpec("buggy", { w: 4, h: 4 })).toEqual(meshSpec("buggy"));
  });

  it("keeps structure height independent of the footprint", () => {
    for (const kind of STRUCTURE_MESH_KINDS) {
      const small = boundingBox(meshSpec(kind, { w: 1, h: 1 }).positions);
      const large = boundingBox(meshSpec(kind, { w: 5, h: 5 }).positions);
      expect(large.max[1]).toBeCloseTo(small.max[1], 5);
    }
  });

  it("changes the structure when the footprint changes", () => {
    const small = boundingBox(meshSpec("yard", { w: 2, h: 2 }).positions);
    const large = boundingBox(meshSpec("yard", { w: 4, h: 4 }).positions);
    expect(large.max[0]).toBeGreaterThan(small.max[0]);
  });
});

function separation(positions: Float32Array, a: number, b: number): number {
  return Math.hypot(
    positions[a * 3] - positions[b * 3],
    positions[a * 3 + 1] - positions[b * 3 + 1],
    positions[a * 3 + 2] - positions[b * 3 + 2],
  );
}

function outwardOffset(
  positions: Float32Array,
  normals: Float32Array,
  quad: number,
  centre: readonly number[],
): number {
  let dot = 0;
  for (let k = 0; k < 3; k++) {
    let centroid = 0;
    for (let corner = 0; corner < 4; corner++) centroid += positions[(quad + corner) * 3 + k] / 4;
    dot += (centroid - centre[k]) * normals[quad * 3 + k];
  }
  return dot;
}

function triangleArea(positions: Float32Array, triangleIndices: readonly number[]): number {
  let area = 0;
  for (let t = 0; t < triangleIndices.length; t += 3) {
    const [a, b, c] = triangleIndices.slice(t, t + 3).map((i) => i * 3);
    const e1 = [0, 1, 2].map((k) => positions[b + k] - positions[a + k]);
    const e2 = [0, 1, 2].map((k) => positions[c + k] - positions[a + k]);
    area +=
      0.5 *
      Math.hypot(
        e1[1] * e2[2] - e1[2] * e2[1],
        e1[2] * e2[0] - e1[0] * e2[2],
        e1[0] * e2[1] - e1[1] * e2[0],
      );
  }
  return area;
}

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

  it.each([Number.NaN, 0.5, Number.POSITIVE_INFINITY])(
    "falls back to neutral for the unassignable owner %s",
    (owner) => {
      expect(ownerColor(owner)).toEqual(NEUTRAL_COLOR);
    },
  );

  it("treats any negative owner as neutral", () => {
    expect(ownerColor(-5)).toEqual(ownerColor(NEUTRAL_OWNER));
  });
});

describe("faction palette", () => {
  it("maps owners to palette entries and wraps around", () => {
    FACTION_PALETTE.forEach((color, owner) => {
      expect(ownerColor(owner)).toEqual(color);
    });
    expect(ownerColor(FACTION_PALETTE.length)).toEqual(FACTION_PALETTE[0]);
    expect(ownerColor(FACTION_PALETTE.length + 1)).toEqual(FACTION_PALETTE[1]);
  });

  it("uses the neutral colour only for negative owners", () => {
    expect(ownerColor(NEUTRAL_OWNER)).toEqual(NEUTRAL_COLOR);
    expect(FACTION_PALETTE).not.toContainEqual(NEUTRAL_COLOR);
  });
});
