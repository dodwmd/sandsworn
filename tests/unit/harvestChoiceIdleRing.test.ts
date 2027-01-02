import { describe, expect, it } from "vitest";
import { createDefLookup } from "../../src/sim/defs";
import { footprintTable } from "../../src/sim/footprints";
import { glintChoice, type Choice } from "../../src/sim/harvestChoice";
import type { Point } from "../../src/sim/pathfinding";
import { ReachView } from "../../src/sim/reachView";
import type { Sim } from "../../src/sim/tick";
import { NO_FLIERS } from "./support/noFliers";
import { HARVESTER_DEF, TABLES, TANK_DEF, makeEconomySim, spawnAt } from "./helpers/economyFixture";

const FOOTPRINTS = footprintTable(TABLES, createDefLookup(TABLES));
const ORIGIN: Point = { x: 10, y: 20 };
const NEAR_FIELD: Point = { x: 20, y: 20 };
const FAR_FIELD: Point = { x: 10, y: 38 };
const MAP_SIZE = 40;
const OWN_SEAT = 0;
const OTHER_SEAT = 1;

function choose(sim: Sim, harvester: number): Choice {
  const view = new ReachView(sim.world, { footprints: FOOTPRINTS, isFlier: NO_FLIERS });
  return glintChoice({ world: sim.world, view }, harvester, ORIGIN, []);
}

function ringOf(sim: Sim, radius: number, owner: number): number[] {
  const ring: number[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
      ring.push(spawnAt(sim, TANK_DEF, owner, [NEAR_FIELD.x + dx, NEAR_FIELD.y + dy]));
    }
  }
  return ring;
}

function scene(radius: number, owner: number): { sim: Sim; harvester: number; ring: number[] } {
  const sim = makeEconomySim({ movement: false, size: MAP_SIZE });
  sim.world.grid.setGlint(NEAR_FIELD.x, NEAR_FIELD.y, 10);
  sim.world.grid.setGlint(FAR_FIELD.x, FAR_FIELD.y, 10);
  const harvester = spawnAt(sim, HARVESTER_DEF, OWN_SEAT, [ORIGIN.x, ORIGIN.y]);
  return { sim, harvester, ring: ringOf(sim, radius, owner) };
}

describe("a glint field ringed by idle friendly units", () => {
  it.each([
    [5, 40],
    [6, 48],
  ])("stays the choice when ringed at radius %i by %i units", (radius, count) => {
    const { sim, harvester, ring } = scene(radius, OWN_SEAT);
    expect(ring).toHaveLength(count);
    expect(choose(sim, harvester)).toEqual({ kind: "go", target: NEAR_FIELD });
  });

  it("is skipped when the ring belongs to another player", () => {
    const { sim, harvester } = scene(5, OTHER_SEAT);
    expect(choose(sim, harvester)).toEqual({ kind: "go", target: FAR_FIELD });
  });

  it("is skipped when the ring units hold an order", () => {
    const { sim, harvester, ring } = scene(5, OWN_SEAT);
    for (const unit of ring) sim.world.store.state[unit] = 1;
    expect(choose(sim, harvester)).toEqual({ kind: "go", target: FAR_FIELD });
  });
});
