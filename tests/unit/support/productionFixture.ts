import { expect } from "vitest";
import type { FactionDef, StructureDef, UnitDef } from "../../../src/data/schema";
import type { ProductionRules } from "../../../src/data/rules";
import type { Footprint } from "../../../src/sim/placement";
import type { Command } from "../../../src/sim/commands";
import { createDefLookup, EntityKind, type DefLookup } from "../../../src/sim/defs";
import { fromInt, toInt } from "../../../src/sim/fixed";
import { installProduction } from "../../../src/sim/production";
import { defIndexOf } from "./defIndex";
import { Sim } from "../../../src/sim/tick";
import { createWorld, spawnEntity, type Player, type SimEvent } from "../../../src/sim/world";

export const RULES: ProductionRules = { lowPowerBuildSpeed: 500, queueLimit: 3 };

const faction = (id: string, modifiers: Record<string, number>, extra: string[]): FactionDef => ({
  id,
  name: id,
  description: "",
  playStyle: "",
  color: "#112233",
  structures: ["yard", "plant", "works", ...extra],
  units: ["grunt", "hauler", "orphan", "stray"],
  modifiers,
});

const structure = (id: string, patch: Partial<StructureDef>): StructureDef => ({
  id,
  name: id,
  footprint: { w: 2, h: 2 },
  cost: 100,
  buildTime: 10,
  hp: 500,
  armour: "light",
  sight: 4000,
  power: 0,
  requires: [],
  function: "special",
  produces: [],
  ...patch,
});

const unit = (id: string, patch: Partial<UnitDef>): UnitDef => ({
  id,
  name: id,
  class: "infantry",
  cost: 100,
  buildTime: 10,
  hp: 200,
  armour: "light",
  speed: 10,
  sight: 1000,
  producedBy: ["works"],
  ...patch,
});

const NEUTRAL = { buildSpeed: 1000, unitCost: 1000, unitHealth: 1000 };

const TABLES = {
  factions: new Map([
    ["red", faction("red", NEUTRAL, ["blue-only"])],
    ["blue", faction("blue", { buildSpeed: 500, unitCost: 500, unitHealth: 250 }, ["blue-only"])],
  ]),
  structures: new Map(
    [
      structure("yard", { cost: 0, buildTime: 0, footprint: { w: 3, h: 3 } }),
      structure("plant", { cost: 100, power: 50, requires: ["yard"] }),
      structure("works", {
        footprint: { w: 3, h: 2 },
        cost: 200,
        buildTime: 20,
        power: -30,
        requires: ["plant"],
        function: "factory",
        produces: ["grunt", "hauler", "stray"],
      }),
      structure("blue-only", { factionOnly: "blue" }),
      structure("tap", { power: -50 }),
    ].map((def) => [def.id, def]),
  ),
  units: new Map(
    [
      unit("grunt", {}),
      unit("hauler", { cost: 50, buildTime: 5 }),
      unit("orphan", {}),
      unit("stray", { producedBy: ["plant"] }),
    ].map((def) => [def.id, def]),
  ),
};

export const DEFS: DefLookup = createDefLookup(TABLES);
export const GRUNT = defIndexOf(TABLES, "grunt");

const players = (): Player[] => [
  { id: 0, factionId: "red", supplies: 1000, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "blue", supplies: 1000, powerProduced: 0, powerUsed: 0, isAI: true },
];

export function makeProduction(rules: ProductionRules = RULES, defs: DefLookup = DEFS): Sim {
  const sim = new Sim(createWorld({ width: 24, height: 24, seed: 3, players: players() }));
  installProduction(sim, defs, rules);
  return sim;
}

export function addStructure(
  sim: Sim,
  id: string,
  owner: number,
  at: readonly [number, number],
): number {
  const entry = DEFS.structure(id);
  if (!entry) throw new Error(id);
  return spawnEntity(sim.world, {
    def: entry.index,
    kind: EntityKind.structure,
    owner,
    x: fromInt(at[0]),
    y: fromInt(at[1]),
    hp: entry.def.hp,
  });
}

export function addSlab(sim: Sim, area: Footprint): void {
  for (let ty = area.y; ty < area.y + area.h; ty++) {
    for (let tx = area.x; tx < area.x + area.w; tx++) {
      sim.world.grid.setTerrain(tx, ty, "rock");
      sim.world.grid.setSlab(tx, ty, true);
    }
  }
}

export function stepAll(sim: Sim, ticks: number): SimEvent[] {
  return Array.from({ length: ticks }, () => sim.step()).flat();
}

export function send(sim: Sim, command: Command, player = 0): string[] {
  sim.submit(command, player);
  return stepAll(sim, 1).flatMap((e) => (e.type === "commandRejected" ? [e.reason] : []));
}

export const queueStructure = (sim: Sim, structureId: string, player = 0): string[] =>
  send(sim, { type: "queueStructure", player, structureId }, player);

export const queueUnit = (sim: Sim, producerId: number, unitId: string, player = 0): string[] =>
  send(sim, { type: "queueUnit", player, producerId, unitId }, player);

export function tileOf(sim: Sim, id: number): [number, number] {
  return [toInt(sim.world.store.x[id]), toInt(sim.world.store.y[id])];
}

export function supplies(sim: Sim, player = 0): number {
  return sim.world.players[player].supplies;
}

export function itemsOf(
  sim: Sim,
): { id: number; progress: number; spent: number; ready: boolean }[] {
  return sim.world.production.items.map(({ id, progress, spent, ready }) => ({
    id,
    progress,
    spent,
    ready,
  }));
}

export function entitiesOfDef(sim: Sim, id: string): number[] {
  const index = DEFS.structure(id)?.index ?? DEFS.unit(id)?.index;
  return [...sim.world.store.alive()].filter((e) => sim.world.store.def[e] === index);
}

export function expectAccepted(reasons: string[]): void {
  expect(reasons).toEqual([]);
}

export function withYard(): Sim {
  const sim = makeProduction();
  addStructure(sim, "yard", 0, [2, 2]);
  return sim;
}

export function withWorks(): { sim: Sim; works: number } {
  const sim = withYard();
  addStructure(sim, "plant", 0, [6, 2]);
  return { sim, works: addStructure(sim, "works", 0, [10, 2]) };
}
