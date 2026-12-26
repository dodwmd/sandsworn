import { planEnemyCommands } from "../../../src/ai/enemy";
import { EMPTY_AI_MEMORY } from "../../../src/ai/types";
import type { AiCommand, OwnedUnit, WaveConfig } from "../../../src/ai/types";
import { built, config, pending, snapshot, unit } from "./aiFixtures";

export interface World {
  idle: Map<string, number>;
  sent: { tick: number; defs: string[] }[];
  queued: string[];
}

interface Options {
  until: number;
  waves: WaveConfig[];
  arrivalEvery?: number;
  producingFrom?: number;
}

const STEP = 50;
const economy = built("power", "refinery", "barracks", "factory");

function worldUnits(world: World): OwnedUnit[] {
  let id = 100;
  return [...world.idle].flatMap(([defId, count]) =>
    Array.from({ length: count }, () => unit(id++, defId)),
  );
}

function applyToWorld(world: World, tick: number, commands: AiCommand[], units: OwnedUnit[]): void {
  for (const command of commands) {
    if (command.type === "queueUnit") world.queued.push(command.unitId);
    if (command.type !== "attackMove") continue;
    const defs = command.unitIds.map((id) => units.find((u) => u.id === id)?.defId ?? "?");
    for (const defId of defs) world.idle.set(defId, (world.idle.get(defId) ?? 0) - 1);
    world.sent.push({ tick, defs });
  }
}

function arriveOne(world: World): void {
  const defId = world.queued.shift();
  if (defId !== undefined) world.idle.set(defId, (world.idle.get(defId) ?? 0) + 1);
}

export function simulate(options: Options): World {
  const world: World = { idle: new Map(), sent: [], queued: [] };
  const arrivalEvery = options.arrivalEvery ?? STEP;
  const levelConfig = { ...config, waves: options.waves };
  let memory = EMPTY_AI_MEMORY;
  for (let tick = 0; tick <= options.until; tick += STEP) {
    if (tick > 0 && tick % arrivalEvery === 0) arriveOne(world);
    const units = worldUnits(world);
    const snap = snapshot({
      structures: economy,
      units: [unit(1, "harvester", "harvesting"), ...units],
      pendingUnits: world.queued.map((defId) => pending(defId)),
    });
    const run = planEnemyCommands(snap, levelConfig, tick, memory);
    memory = run.memory;
    const producing = tick >= (options.producingFrom ?? 0);
    const accepted = run.commands.filter((c) => producing || c.type !== "queueUnit");
    applyToWorld(world, tick, accepted, units);
  }
  return world;
}
