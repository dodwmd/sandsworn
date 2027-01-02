import { describe, expect, it } from "vitest";
import { canBuildSlab } from "../../src/sim/placement";
import { hashWorld } from "../../src/sim/hash";
import { committedSupplies } from "../../src/sim/production-queue";
import { Grid } from "../../src/sim/terrain";
import {
  addSlab,
  addStructure,
  makeProduction,
  queueStructure,
  RULES,
  send,
  stepAll,
  supplies,
} from "./support/productionFixture";
import type { Sim } from "../../src/sim/tick";

const BASE = { x: 4, y: 4, w: 3, h: 3 };

function rockGrid(): Grid {
  const grid = new Grid(12, 12);
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) grid.setTerrain(x, y, "rock");
  grid.setSlab(5, 5, true);
  return grid;
}

function slabbedSim(): Sim {
  const sim = makeProduction();
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) sim.world.grid.setTerrain(x, y, "rock");
  }
  addSlab(sim, BASE);
  return sim;
}

const placeSlab = (sim: Sim, x: number, y: number, player = 0): string[] =>
  send(sim, { type: "placeSlab", player, x, y }, player);

describe("canBuildSlab", () => {
  it("accepts bare rock beside a slab on each of the four sides", () => {
    const grid = rockGrid();
    for (const [x, y] of [
      [4, 5],
      [6, 5],
      [5, 4],
      [5, 6],
    ]) {
      expect(canBuildSlab(grid, x, y)).toEqual({ ok: true });
    }
  });

  it("rejects rock that only touches a slab at a corner", () => {
    expect(canBuildSlab(rockGrid(), 6, 6)).toEqual({ ok: false, reason: "notAdjacent" });
  });

  it.each([
    [4, 4],
    [6, 4],
    [4, 6],
    [6, 6],
  ])("rejects rock at %i,%i that touches the slab only at a corner", (x, y) => {
    expect(canBuildSlab(rockGrid(), x, y)).toEqual({ ok: false, reason: "notAdjacent" });
  });

  it("does not wrap a tile at the left edge onto the end of the row above", () => {
    const grid = new Grid(4, 4);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) grid.setTerrain(x, y, "rock");
    grid.setSlab(3, 0, true);
    expect(canBuildSlab(grid, 0, 1)).toEqual({ ok: false, reason: "notAdjacent" });
    grid.setSlab(0, 3, true);
    expect(canBuildSlab(grid, 3, 2)).toEqual({ ok: false, reason: "notAdjacent" });
  });

  it("rejects rock far from any slab", () => {
    expect(canBuildSlab(rockGrid(), 10, 10)).toEqual({ ok: false, reason: "notAdjacent" });
  });

  it("rejects sand and glint as notRock", () => {
    const grid = rockGrid();
    grid.setTerrain(4, 5, "sand");
    grid.setTerrain(6, 5, "glint");
    expect(canBuildSlab(grid, 4, 5)).toEqual({ ok: false, reason: "notRock" });
    expect(canBuildSlab(grid, 6, 5)).toEqual({ ok: false, reason: "notRock" });
  });

  it("rejects a tile the judge cannot see before looking at its slab", () => {
    const blind = (): boolean => false;
    expect(canBuildSlab(rockGrid(), 5, 5, blind)).toEqual({ ok: false, reason: "notSeen" });
    expect(canBuildSlab(rockGrid(), 6, 5, blind)).toEqual({ ok: false, reason: "notSeen" });
  });

  it("answers terrain and bounds before sight, since terrain is public", () => {
    const blind = (): boolean => false;
    const grid = rockGrid();
    grid.setTerrain(4, 5, "sand");
    expect(canBuildSlab(grid, 4, 5, blind)).toEqual({ ok: false, reason: "notRock" });
    expect(canBuildSlab(grid, -1, 5, blind)).toEqual({ ok: false, reason: "outOfBounds" });
  });

  it("ignores a neighbour slab the judge cannot see", () => {
    const notBase = (x: number, y: number): boolean => !(x === 5 && y === 5);
    expect(canBuildSlab(rockGrid(), 6, 5, notBase)).toEqual({ ok: false, reason: "notAdjacent" });
  });

  it("rejects an existing slab", () => {
    expect(canBuildSlab(rockGrid(), 5, 5)).toEqual({ ok: false, reason: "alreadySlab" });
  });

  it("treats a tile beside the map edge as adjacent to nothing outside", () => {
    const grid = new Grid(4, 4);
    for (let x = 0; x < 4; x++) grid.setTerrain(x, 0, "rock");
    grid.setSlab(0, 0, true);
    expect(canBuildSlab(grid, 1, 0)).toEqual({ ok: true });
    expect(canBuildSlab(grid, -1, 0)).toEqual({ ok: false, reason: "outOfBounds" });
  });
});

describe("placeSlab command", () => {
  it("lays the slab, charges the slab cost and announces it", () => {
    const sim = slabbedSim();
    sim.submit({ type: "placeSlab", player: 0, x: 7, y: 5 }, 0);
    const events = stepAll(sim, 1);
    expect(sim.world.grid.slab(7, 5)).toBe(true);
    expect(supplies(sim)).toBe(1000 - RULES.slabCost);
    expect(events).toContainEqual({ type: "slabPlaced", player: 0, x: 7, y: 5 });
  });

  it("lays a fast-move chain of tiles, each touching the one before, in one tick", () => {
    const sim = slabbedSim();
    const chain = [7, 8, 9, 10].map((x) => ({ x, y: 5 }));
    for (const tile of chain) sim.submit({ type: "placeSlab", player: 0, ...tile }, 0);
    const events = stepAll(sim, 1);
    expect(events.filter((e) => e.type === "commandRejected")).toEqual([]);
    expect(events.filter((e) => e.type === "slabPlaced")).toHaveLength(chain.length);
    expect(chain.every(({ x, y }) => sim.world.grid.slab(x, y))).toBe(true);
    expect(supplies(sim)).toBe(1000 - RULES.slabCost * chain.length);
  });

  it("changes the world hash", () => {
    const built = slabbedSim();
    const refused = slabbedSim();
    placeSlab(built, 7, 5);
    placeSlab(refused, 10, 10);
    expect(hashWorld(built.world)).not.toBe(hashWorld(refused.world));
  });

  it("grows the base outward one tile at a time", () => {
    const sim = slabbedSim();
    expect(placeSlab(sim, 7, 5)).toEqual([]);
    expect(placeSlab(sim, 8, 5)).toEqual([]);
    expect(supplies(sim)).toBe(1000 - 2 * RULES.slabCost);
  });

  it.each([
    ["sand", 7, 5, "notRock"],
    ["an existing slab", 5, 5, "alreadySlab"],
    ["a tile away from every slab", 10, 10, "notAdjacent"],
  ])("rejects %s and charges nothing", (name, x, y, reason) => {
    const sim = slabbedSim();
    if (name === "sand") sim.world.grid.setTerrain(x, y, "sand");
    const before = [...sim.world.grid.slabs];
    expect(placeSlab(sim, x, y)).toEqual([reason]);
    expect(supplies(sim)).toBe(1000);
    expect([...sim.world.grid.slabs]).toEqual(before);
  });

  it("rejects a slab the player cannot afford", () => {
    const sim = slabbedSim();
    sim.world.players[0].supplies = RULES.slabCost - 1;
    expect(placeSlab(sim, 7, 5)).toEqual(["notEnoughSupplies"]);
    expect(sim.world.grid.slab(7, 5)).toBe(false);
    expect(supplies(sim)).toBe(RULES.slabCost - 1);
  });

  it("accepts a slab that spends exactly the supplies left", () => {
    const sim = slabbedSim();
    sim.world.players[0].supplies = RULES.slabCost;
    expect(placeSlab(sim, 7, 5)).toEqual([]);
    expect(supplies(sim)).toBe(0);
  });

  it("does not spend glint already committed to a queued structure", () => {
    const sim = slabbedSim();
    addStructure(sim, "yard", 0, [0, 0]);
    queueStructure(sim, "plant");
    sim.world.players[0].supplies = committedSupplies(sim.world, 0) + RULES.slabCost - 1;
    expect(placeSlab(sim, 7, 5)).toEqual(["notEnoughSupplies"]);
  });

  it("rejects a slab placed for another player", () => {
    const sim = slabbedSim();
    expect(send(sim, { type: "placeSlab", player: 1, x: 7, y: 5 }, 0)).toEqual(["wrongOwner"]);
    expect(sim.world.grid.slab(7, 5)).toBe(false);
  });

  it("lets a structure stand on a slab that was built in play", () => {
    const sim = slabbedSim();
    addStructure(sim, "yard", 0, [0, 0]);
    queueStructure(sim, "plant");
    stepAll(sim, 10);
    const place = { type: "placeStructure", player: 0, structureId: "plant", x: 6, y: 4 } as const;
    expect(send(sim, place)).toEqual(["invalidTile"]);
    expect(placeSlab(sim, 7, 4)).toEqual([]);
    expect(placeSlab(sim, 7, 5)).toEqual([]);
    expect(send(sim, place)).toEqual([]);
  });
});
