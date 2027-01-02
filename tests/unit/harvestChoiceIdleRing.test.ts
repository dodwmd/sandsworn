import { describe, expect, it } from "vitest";
import { createDefLookup } from "../../src/sim/defs";
import { footprintTable } from "../../src/sim/footprints";
import { glintChoice, type Choice } from "../../src/sim/harvestChoice";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import type { Point } from "../../src/sim/pathfinding";
import { ReachView } from "../../src/sim/reachView";
import type { Sim } from "../../src/sim/tick";
import { NO_FLIERS } from "./support/noFliers";
import {
  HARVESTER_DEF,
  SPEEDS,
  TABLES,
  TANK_DEF,
  makeEconomySim,
  spawnAt,
} from "./helpers/economyFixture";

const FOOTPRINTS = footprintTable(TABLES, createDefLookup(TABLES));
const ORIGIN: Point = { x: 10, y: 20 };
const NEAR_FIELD: Point = { x: 20, y: 20 };
const FAR_FIELD: Point = { x: 10, y: 38 };
const MAP_SIZE = 40;
const OWN_SEAT = 0;
const OTHER_SEAT = 1;

function viewOf(sim: Sim, speeds: Int32Array = SPEEDS): ReachView {
  return new ReachView(sim.world, { footprints: FOOTPRINTS, isFlier: NO_FLIERS }, speeds);
}

function choose(sim: Sim, harvester: number, view: ReachView = viewOf(sim)): Choice {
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

  it("is skipped when the ring units are mid-task", () => {
    const { sim, harvester, ring } = scene(5, OWN_SEAT);
    for (const unit of ring) sim.world.store.state[unit] = HarvestState.ToGlint;
    expect(choose(sim, harvester)).toEqual({ kind: "go", target: FAR_FIELD });
  });

  it("is skipped when the ring units hold position", () => {
    const { sim, harvester, ring } = scene(5, OWN_SEAT);
    for (const unit of ring) sim.world.store.order[unit] = Order.Hold;
    expect(choose(sim, harvester)).toEqual({ kind: "go", target: FAR_FIELD });
  });

  it("is skipped when the ring units cannot move", () => {
    const { sim, harvester } = scene(5, OWN_SEAT);
    const immobile = SPEEDS.map((speed, def) => (def === TANK_DEF ? 0 : speed));
    expect(choose(sim, harvester, viewOf(sim, immobile))).toEqual({
      kind: "go",
      target: FAR_FIELD,
    });
  });

  it("serves each seat from one shared view whichever seat asks first", () => {
    const { sim, harvester } = scene(5, OWN_SEAT);
    const rival = spawnAt(sim, HARVESTER_DEF, OTHER_SEAT, [ORIGIN.x, ORIGIN.y + 1]);
    const near = { kind: "go", target: NEAR_FIELD };
    const far = { kind: "go", target: FAR_FIELD };
    const ownFirst = viewOf(sim);
    expect([choose(sim, harvester, ownFirst), choose(sim, rival, ownFirst)]).toEqual([near, far]);
    const rivalFirst = viewOf(sim);
    expect([choose(sim, rival, rivalFirst), choose(sim, harvester, rivalFirst)]).toEqual([
      far,
      near,
    ]);
  });
});
