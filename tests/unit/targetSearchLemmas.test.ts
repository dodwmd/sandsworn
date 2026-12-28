import { describe, expect, it } from "vitest";
import type { StructureDef } from "../../src/data/schema";
import { centreOf } from "../../src/sim/combatReach";
import { combatTable } from "../../src/sim/combatTable";
import { EntityKind } from "../../src/sim/defs";
import { ONE } from "../../src/sim/fixed";
import { SpatialHash } from "../../src/sim/spatial";
import { candidatesInReach, indexTarget } from "../../src/sim/targetSearch";
import { createWorld, spawnEntity } from "../../src/sim/world";
import { data, defs, multipliers } from "./support/combatFixture";

type Footprint = readonly [number, number];

function tableWithFootprints(footprints: readonly Footprint[]): ReturnType<typeof combatTable> {
  const yard = data.structures.get("yard");
  if (!yard) throw new Error("fixture yard missing");
  const structures = new Map(data.structures);
  footprints.forEach(([w, h], position) => {
    const clone: StructureDef = { ...yard, id: `synthetic-${String(position)}` };
    structures.set(clone.id, { ...clone, footprint: { w, h } });
  });
  return combatTable({ structures, units: data.units }, multipliers);
}

const FOOTPRINT_MIXES: readonly (readonly Footprint[])[] = [
  [[32, 1]],
  [[1, 32]],
  [[32, 32]],
  [
    [32, 1],
    [1, 32],
  ],
  [
    [20, 20],
    [32, 1],
    [5, 9],
  ],
  [[3, 3]],
];

describe("lemma 1: slack is at least the exact half-diagonal of every def", () => {
  it.each(FOOTPRINT_MIXES)("for the synthetic footprints %j", (...footprints) => {
    const table = tableWithFootprints(footprints);
    for (let def = 0; def < table.defCount; def++) {
      const squaredDiagonal = table.width[def] ** 2 + table.height[def] ** 2;
      expect((2 * table.slack) ** 2).toBeGreaterThanOrEqual(squaredDiagonal * ONE ** 2);
    }
  });

  it.each(FOOTPRINT_MIXES)("and wastes under two fixed units for %j", (...footprints) => {
    const table = tableWithFootprints(footprints);
    const widest = Math.max(
      ...Array.from(table.width, (w, def) => Math.hypot(w, table.height[def]) * ONE),
    );
    expect(table.slack - widest / 2).toBeLessThan(2);
  });
});

function lcg(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return state / 2 ** 32;
  };
}

const SIDE = 64;
const REACH = 4000;
const SLACK = 140_000;
const RADIUS = REACH + SLACK;
const CENTRE = { x: 30 * ONE + 12345, y: 31 * ONE + 54321 };

function boundaryOffsets(): [number, number][] {
  const offsets: [number, number][] = [];
  for (const delta of [-1, 0, 1]) {
    const r = RADIUS + delta;
    offsets.push([r, 0], [-r, 0], [0, r], [0, -r]);
  }
  return offsets;
}

function randomOffsets(count: number): [number, number][] {
  const next = lcg(20260101);
  return Array.from({ length: count }, (): [number, number] => [
    Math.round((next() - 0.5) * 2 * RADIUS * 1.5),
    Math.round((next() - 0.5) * 2 * RADIUS * 1.5),
  ]);
}

describe("lemma 2: candidatesInReach is exactly the ids within reach + slack", () => {
  const offsets = [...boundaryOffsets(), ...randomOffsets(400)];

  it("returns no miss and no extra for points on, just inside and just outside the bound", () => {
    const index = new SpatialHash(SIDE, SIDE, 4);
    offsets.forEach(([dx, dy], id) => {
      index.insert(id, CENTRE.x + dx, CENTRE.y + dy);
    });
    const expected = offsets
      .map(([dx, dy], id) => ({ id, within: dx * dx + dy * dy <= RADIUS * RADIUS }))
      .filter(({ within }) => within)
      .map(({ id }) => id);
    expect(candidatesInReach(index, CENTRE, REACH, SLACK)).toEqual(expected);
  });
});

describe("lemma 2 through indexTarget: a target is indexed at its footprint centre", () => {
  const yardDef = defs.structure("yard");

  function indexedYard(): { index: SpatialHash; id: number; centre: { x: number; y: number } } {
    const table = combatTable(data, multipliers);
    const world = createWorld({ width: SIDE, height: SIDE, seed: 1, players: [] });
    if (!yardDef) throw new Error("yard missing");
    const id = spawnEntity(world, {
      def: yardDef.index,
      kind: EntityKind.structure,
      owner: 0,
      x: 10 * ONE,
      y: 10 * ONE,
      hp: 1,
    });
    const index = new SpatialHash(SIDE, SIDE, 4);
    indexTarget(index, world, table, id);
    return { index, id, centre: centreOf(world, table, id) };
  }

  it.each([
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ])("finds it exactly at the bound and not one unit beyond, direction %i,%i", (dx, dy) => {
    const { index, id, centre } = indexedYard();
    const at = (distance: number): number[] =>
      candidatesInReach(
        index,
        { x: centre.x + dx * distance, y: centre.y + dy * distance },
        REACH,
        SLACK,
      );
    expect(at(RADIUS)).toEqual([id]);
    expect(at(RADIUS + 1)).toEqual([]);
  });
});
