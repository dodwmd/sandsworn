import { describe, expect, it } from "vitest";
import { fromInt } from "../../src/sim/fixed";
import { installGameSystems } from "../../src/sim/gameSystems";
import { EntityKind } from "../../src/sim/defs";
import type { StormSchedule } from "../../src/sim/storm";
import { installStorm } from "../../src/sim/stormSystem";
import { Sim } from "../../src/sim/tick";
import {
  createWorld,
  despawnEntity,
  spawnEntity,
  type Player,
  type SimEvent,
} from "../../src/sim/world";
import { combatRig, data, defs } from "./support/combatFixture";
import { defs as fogDefs, SCOUT } from "./support/fogFixture";
import { carryingScene, DEFS, liftRig, spawn, stepTimes } from "./support/lifterFixture";
import {
  addSlab,
  addStructure,
  itemsOf,
  makeProduction,
  queueStructure,
  queueUnit,
  stepAll,
  withWorks,
  withYard,
} from "./support/productionFixture";
import { newSim as reliefSim, runUntil, settledTick } from "./support/reliefFixture";
import { requireLevel, spawnShipped } from "./support/shippedData";
import { rig as wyrmRig, spawnPrey, spawnWyrm } from "./support/wyrmFixture";

const TWO_SEATS: Player[] = [
  { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "tessarine", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

const everywhere: StormSchedule = {
  startTick: 0,
  warningTicks: 0,
  durationTicks: 4,
  unitDirection: { x: fromInt(1), y: 0 },
  speed: 0,
  startOffset: fromInt(100),
  width: fromInt(200),
  damagePerTick: 7,
};

function ofType(events: readonly SimEvent[], type: SimEvent["type"]): SimEvent[] {
  return events.filter((event) => event.type === type);
}

function combatKill(): SimEvent[] {
  const rig = combatRig();
  rig.spawn("infantry", 0, 4, 5);
  const enemy = rig.spawn("infantry", 1, 6, 5);
  rig.sim.world.store.hp[enemy] = 7;
  return rig.run(1);
}

function structureKill(): SimEvent[] {
  const rig = combatRig();
  rig.spawn("infantry", 0, 6, 11);
  const refinery = rig.spawn("refinery", 1, 10, 11);
  rig.spawn("barracks", 1, 20, 20);
  rig.sim.world.store.hp[refinery] = 1;
  return rig.run(1);
}

function stormKill(): SimEvent[] {
  const sim = new Sim(createWorld({ width: 20, height: 20, seed: 3, players: TWO_SEATS }));
  installStorm(sim, [everywhere], fogDefs);
  spawnEntity(sim.world, {
    def: SCOUT,
    kind: EntityKind.unit,
    owner: 1,
    x: fromInt(6),
    y: fromInt(5),
    hp: 1,
  });
  return stepTimes(sim, 2);
}

function devour(): SimEvent[] {
  const sim = new Sim(createWorld({ width: 32, height: 32, seed: 1, players: TWO_SEATS }));
  installGameSystems(sim, data, requireLevel(data, "level-01"));
  const wyrm = spawnShipped(sim, defs, "sandwyrm", { owner: -1, x: 10, y: 10 });
  expect(wyrm).toBe(0);
  spawnShipped(sim, defs, "infantry", { owner: 0, x: 10, y: 11 });
  return sim.step();
}

function warningWithTwoAssets(): SimEvent[] {
  const { sim, vibration } = wyrmRig();
  spawnWyrm(sim, 2, 6);
  vibration.emit(6, 6, 200);
  spawnPrey(sim, 3, 8);
  spawnPrey(sim, 4, 8);
  return sim.step();
}

function lift(): SimEvent[] {
  const sim = liftRig();
  const lifter = spawn(sim, DEFS.lifter, 8, 5);
  const tank = spawn(sim, DEFS.tank, 8, 5);
  sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
  return stepTimes(sim, 1);
}

function drop(): SimEvent[] {
  const { sim, lifter } = carryingScene();
  sim.submit({ type: "liftDrop", lifterId: lifter, x: 8, y: 5 }, 0);
  return stepTimes(sim, 30);
}

function cargoDeath(): SimEvent[] {
  const { sim, lifter } = carryingScene();
  despawnEntity(sim.world, lifter);
  return sim.step();
}

function unitReady(): SimEvent[] {
  const { sim, works } = withWorks();
  queueUnit(sim, works, "hauler");
  return stepAll(sim, 4);
}

function structureReady(): SimEvent[] {
  const sim = withYard();
  queueStructure(sim, "plant");
  expect(itemsOf(sim)).toHaveLength(1);
  addStructure(sim, "yard", 1, [20, 20]);
  return stepAll(sim, 9);
}

function slabLaid(): SimEvent[] {
  const sim = makeProduction();
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) sim.world.grid.setTerrain(x, y, "rock");
  }
  addSlab(sim, { x: 4, y: 4, w: 3, h: 3 });
  sim.submit({ type: "placeSlab", player: 0, x: 7, y: 5 }, 0);
  return stepAll(sim, 1);
}

function replacementHarvesterDelivered(): SimEvent[] {
  return runUntil(reliefSim({ refineryAt: { x: 12, y: 30 } }), settledTick);
}

interface Row {
  readonly name: string;
  readonly emitted: () => SimEvent[];
  readonly type: SimEvent["type"];
  readonly expected: SimEvent[];
}

const ROWS: Row[] = [
  {
    name: "a combat kill, on a tile where x differs from y",
    emitted: combatKill,
    type: "unitDied",
    expected: [{ type: "unitDied", id: 1, owner: 1, x: 6, y: 5 }],
  },
  {
    name: "a destroyed structure with a non-square footprint",
    emitted: structureKill,
    type: "structureDestroyed",
    expected: [{ type: "structureDestroyed", id: 1, owner: 1, x: 10, y: 11, w: 3, h: 2 }],
  },
  {
    name: "a storm death of the other seat's unit",
    emitted: stormKill,
    type: "unitDied",
    expected: [{ type: "unitDied", id: 0, owner: 1, x: 6, y: 5 }],
  },
  {
    name: "a devour, the prey's tile differing from the wyrm's",
    emitted: devour,
    type: "unitDevoured",
    expected: [{ type: "unitDevoured", id: 1, owner: 0, x: 10, y: 11 }],
  },
  {
    name: "a warning with two assets in range names the lower id",
    emitted: warningWithTwoAssets,
    type: "wyrmWarning",
    expected: [{ type: "wyrmWarning", assetId: 1, owner: 0, x: 3, y: 6 }],
  },
  {
    name: "a lift",
    emitted: lift,
    type: "unitLifted",
    expected: [{ type: "unitLifted", id: 1, lifterId: 0 }],
  },
  {
    name: "a drop",
    emitted: drop,
    type: "unitDropped",
    expected: [{ type: "unitDropped", id: 1, x: 8, y: 5 }],
  },
  {
    name: "the cargo of a destroyed lifter",
    emitted: cargoDeath,
    type: "unitDied",
    expected: [{ type: "unitDied", id: 1, owner: 0, x: 8, y: 5 }],
  },
  {
    name: "a produced unit",
    emitted: unitReady,
    type: "buildComplete",
    expected: [{ type: "buildComplete", id: 3 }],
  },
  {
    name: "a finished queue structure",
    emitted: structureReady,
    type: "structureReady",
    expected: [{ type: "structureReady", itemId: 0, player: 0 }],
  },
  {
    name: "a laid slab",
    emitted: slabLaid,
    type: "slabPlaced",
    expected: [{ type: "slabPlaced", player: 0, x: 7, y: 5 }],
  },
  {
    name: "a replacement harvester set down",
    emitted: replacementHarvesterDelivered,
    type: "harvesterDelivered",
    expected: [{ type: "harvesterDelivered", id: 2, x: 11, y: 29 }],
  },
];

describe("events as the sim emits them", () => {
  it.each(ROWS)("$name", ({ emitted, type, expected }) => {
    expect(ofType(emitted(), type)).toEqual(expected);
  });
});
