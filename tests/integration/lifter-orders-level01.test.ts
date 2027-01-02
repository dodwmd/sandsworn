import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createRejectNotice } from "../../src/game/rejectNotice";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { fromInt, toInt } from "../../src/sim/fixed";
import type { Sim } from "../../src/sim/tick";
import type { PointerHandlers } from "../../src/ui/canvasPointer";
import { spawnEntity, type SimEvent } from "../../src/sim/world";
import { selectedUnitFromDef, type ClickTarget } from "../../src/ui/commands";
import { withLiftOrders } from "../../src/ui/liftInput";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, withoutWyrms } from "../unit/support/shippedData";
import { snapshotOfRows } from "../unit/support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = withoutWyrms(requireLevel(data, "level-01"));
const PLAYER = 0;
const FLIGHT_TICKS = 400;

function requiredUnit(id: string): NonNullable<ReturnType<typeof defs.unit>> {
  const entry = defs.unit(id);
  if (!entry) throw new Error(`shipped data lacks ${id}`);
  return entry;
}

const lifterDef = requiredUnit("lifter");
const harvesterDef = requiredUnit("harvester");

function newSim(): Sim {
  return createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 3 },
    level,
  );
}

function ownHarvester(sim: Sim): number {
  const { store } = sim.world;
  const found = [...store.alive()].find(
    (id) => store.def[id] === harvesterDef.index && store.owner[id] === PLAYER,
  );
  if (found === undefined) throw new Error("no own harvester on level-01");
  return found;
}

function spawnLifterBeside(sim: Sim, id: number): number {
  const { store } = sim.world;
  return spawnEntity(sim.world, {
    def: lifterDef.index,
    kind: EntityKind.unit,
    owner: PLAYER,
    x: store.x[id] + fromInt(1),
    y: store.y[id],
    hp: lifterDef.def.hp,
  });
}

function rockCellNear(sim: Sim, id: number): { x: number; y: number } {
  const { grid, store } = sim.world;
  const [cx, cy] = [toInt(store.x[id]), toInt(store.y[id])];
  for (let radius = 3; radius < 20; radius++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (grid.inBounds(cx + dx, cy + radius) && grid.terrain(cx + dx, cy + radius) === "rock") {
        return { x: cx + dx, y: cy + radius };
      }
    }
  }
  throw new Error("no rock cell near the harvester");
}

function stepUntil(sim: Sim, done: () => boolean): void {
  for (let tick = 0; tick < FLIGHT_TICKS && !done(); tick++) sim.step();
  expect(done()).toBe(true);
}

interface Rig {
  readonly sim: Sim;
  readonly lifter: number;
  readonly events: SimEvent[];
  readonly rightClick: (target: ClickTarget) => void;
}

function entityTarget(sim: Sim, id: number): ClickTarget {
  const { store } = sim.world;
  return {
    kind: "entity",
    id,
    owner: PLAYER,
    unitClass: "harvester",
    refinery: false,
    x: toInt(store.x[id]),
    y: toInt(store.y[id]),
  };
}

function rigOn(sim: Sim, lifter: number): Rig {
  const events: SimEvent[] = [];
  const unit = selectedUnitFromDef(lifter, PLAYER, lifterDef.def);
  let clicked: ClickTarget | null = null;
  const plain: PointerHandlers = {
    preview: () => undefined,
    select: () => undefined,
    order: () => undefined,
  };
  const handlers = withLiftOrders(plain, {
    player: PLAYER,
    liveSelection: () => [unit],
    targetAt: () => clicked,
    carrying: (id) => sim.world.store.carriedBy.includes(id),
    notice: () => undefined,
    send: (command) => {
      if (command) sim.submit(command, PLAYER);
      events.push(...sim.step());
    },
  });
  return {
    sim,
    lifter,
    events,
    rightClick(target) {
      clicked = target;
      handlers.order({ sx: 0, sy: 0 }, { shift: false, meta: false });
    },
  };
}

function rigWithHarvester(): Rig & { harvester: number } {
  const sim = newSim();
  const harvester = ownHarvester(sim);
  return { ...rigOn(sim, spawnLifterBeside(sim, harvester)), harvester };
}

describe("lifter orders on level-01 through withLiftOrders", () => {
  it("carries a harvester and sets it down on rock", () => {
    const { sim, lifter, harvester, rightClick } = rigWithHarvester();
    rightClick(entityTarget(sim, harvester));
    stepUntil(sim, () => sim.world.store.carriedBy[harvester] === lifter);

    const cell = rockCellNear(sim, harvester);
    rightClick({ kind: "ground", ...cell });
    stepUntil(sim, () => sim.world.store.carriedBy[harvester] === -1);
    expect(sim.world.grid.terrain(cell.x, cell.y)).toBe("rock");
    expect([toInt(sim.world.store.x[harvester]), toInt(sim.world.store.y[harvester])]).toEqual([
      cell.x,
      cell.y,
    ]);
  });

  it("shows the sim refusal of a second pickup through the reject notice", () => {
    const { sim, lifter, harvester, events, rightClick } = rigWithHarvester();
    rightClick(entityTarget(sim, harvester));
    stepUntil(sim, () => sim.world.store.carriedBy[harvester] === lifter);
    const second = spawnEntity(sim.world, {
      def: harvesterDef.index,
      kind: EntityKind.unit,
      owner: PLAYER,
      x: sim.world.store.x[lifter],
      y: sim.world.store.y[lifter],
      hp: harvesterDef.def.hp,
    });
    rightClick(entityTarget(sim, second));
    expect(events).toContainEqual({
      type: "commandRejected",
      player: PLAYER,
      reason: "overCapacity",
    });
    const snapshot = { ...snapshotOfRows(1, []), events };
    expect(createRejectNotice(PLAYER).observe(snapshot)).toBe("Over capacity");
  });
  it("sets the cargo down on the nearest free tile when the drop tile is occupied, with no reject", () => {
    const { sim, lifter, harvester, events, rightClick } = rigWithHarvester();
    rightClick(entityTarget(sim, harvester));
    stepUntil(sim, () => sim.world.store.carriedBy[harvester] === lifter);
    const cell = rockCellNear(sim, harvester);
    spawnEntity(sim.world, {
      def: harvesterDef.index,
      kind: EntityKind.unit,
      owner: PLAYER,
      x: fromInt(cell.x),
      y: fromInt(cell.y),
      hp: harvesterDef.def.hp,
    });
    rightClick({ kind: "ground", ...cell });
    stepUntil(sim, () => sim.world.store.carriedBy[harvester] === -1);
    const landed = {
      x: toInt(sim.world.store.x[harvester]),
      y: toInt(sim.world.store.y[harvester]),
    };
    expect(landed).not.toEqual(cell);
    expect(Math.max(Math.abs(landed.x - cell.x), Math.abs(landed.y - cell.y))).toBe(1);
    expect(events.filter((event) => event.type === "commandRejected")).toEqual([]);
  });
});
