import { describe, expect, it } from "vitest";
import { hashWorld } from "../../src/sim/hash";
import { Fog } from "../../src/sim/fog";
import type { Sim } from "../../src/sim/tick";
import { addSlab, makeProduction, send } from "./support/productionFixture";

const OWN_BASE = { x: 4, y: 4, w: 3, h: 3 };
const VIEWER = { x: 5, y: 5, radius: 3 };
const VISIBLE_EDGE = { x: 8, y: 5 };
const UNSEEN = { x: 11, y: 5 };
const SEAT = 0;

interface Spy {
  readonly enemySlabs: readonly { x: number; y: number }[];
}

function seatWithSight({ enemySlabs }: Spy): Sim {
  const sim = makeProduction();
  const { grid } = sim.world;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) grid.setTerrain(x, y, "rock");
  addSlab(sim, OWN_BASE);
  for (const { x, y } of enemySlabs) grid.setSlab(x, y, true);
  const fog = new Fog(grid.width, grid.height, 2);
  fog.update(SEAT, [VIEWER]);
  sim.attachFog({ fog, update: () => undefined, footprintOf: () => ({ w: 1, h: 1 }) });
  return sim;
}

const lay = (sim: Sim, at: { x: number; y: number }): string[] =>
  send(sim, { type: "placeSlab", player: SEAT, ...at }, SEAT);

function answersWith(enemySlabs: Spy["enemySlabs"], at: { x: number; y: number }): string[] {
  return lay(seatWithSight({ enemySlabs }), at);
}

describe("placeSlab when the seat cannot see the tile", () => {
  it("refuses a tile out of sight whether or not an enemy slab is on it", () => {
    expect(answersWith([], UNSEEN)).toEqual(["notSeen"]);
    expect(answersWith([UNSEEN], UNSEEN)).toEqual(["notSeen"]);
  });

  it("does not turn an unseen enemy slab next to a visible tile into adjacency", () => {
    const beyondSight = { x: VISIBLE_EDGE.x + 1, y: VISIBLE_EDGE.y };
    expect(answersWith([], VISIBLE_EDGE)).toEqual(["notAdjacent"]);
    expect(answersWith([beyondSight], VISIBLE_EDGE)).toEqual(["notAdjacent"]);
  });

  it("counts a slab on a visible neighbour as adjacency", () => {
    const visibleNeighbour = { x: 7, y: 5 };
    const sim = seatWithSight({ enemySlabs: [] });
    sim.world.grid.setSlab(visibleNeighbour.x, visibleNeighbour.y, true);
    expect(lay(sim, { x: 8, y: 5 })).toEqual([]);
  });

  it("still answers alreadySlab for a slab the seat sees", () => {
    expect(answersWith([], { x: 5, y: 5 })).toEqual(["alreadySlab"]);
  });

  it("charges and lays a visible tile next to its own slab, with or without a hidden enemy slab", () => {
    for (const enemySlabs of [[], [UNSEEN]]) {
      const sim = seatWithSight({ enemySlabs });
      expect(lay(sim, { x: 7, y: 5 })).toEqual([]);
      expect(sim.world.grid.slab(7, 5)).toBe(true);
    }
  });

  it("leaves the world identical after a refusal whether or not the hidden slab exists", () => {
    const without = seatWithSight({ enemySlabs: [] });
    const withSlab = seatWithSight({ enemySlabs: [UNSEEN] });
    lay(without, UNSEEN);
    lay(withSlab, UNSEEN);
    withSlab.world.grid.setSlab(UNSEEN.x, UNSEEN.y, false);
    expect(hashWorld(withSlab.world)).toBe(hashWorld(without.world));
  });
});

describe("placeSlab by sight that has lapsed or belongs to another seat", () => {
  it("refuses a tile the seat only remembers", () => {
    const sim = seatWithSight({ enemySlabs: [] });
    sim.fog?.update(SEAT, []);
    expect(lay(sim, { x: 7, y: 5 })).toEqual(["notSeen"]);
  });

  it("judges each seat by its own sight", () => {
    const sim = seatWithSight({ enemySlabs: [] });
    sim.fog?.update(1, [VIEWER]);
    sim.fog?.update(SEAT, []);
    expect(send(sim, { type: "placeSlab", player: 1, x: 7, y: 5 }, 1)).toEqual([]);
    expect(lay(sim, { x: 7, y: 6 })).toEqual(["notSeen"]);
  });
});

describe("placeSlab without a fog layer", () => {
  it("judges on the grid alone", () => {
    const sim = makeProduction();
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) sim.world.grid.setTerrain(x, y, "rock");
    addSlab(sim, OWN_BASE);
    expect(lay(sim, UNSEEN)).toEqual(["notAdjacent"]);
    expect(lay(sim, { x: 7, y: 5 })).toEqual([]);
  });
});
