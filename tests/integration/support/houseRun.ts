import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import { createDefLookup } from "../../../src/sim/defs";
import type { LoggedCommand } from "../../../src/sim/commands";
import { createSimFromInit } from "../../../src/worker/simFactory";
import { createCommander } from "./houseCommander";
import { HOUSE_SCRIPTS } from "./houseScripts";

export const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);

const RUN_LIMIT_TICKS = 48000;
const SNAPSHOT_EVERY = 1000;

export interface HouseRun {
  readonly outcome: "victory" | "defeat" | "running";
  readonly endTick: number;
  readonly firstArmyTick: number | undefined;
  readonly rejections: string[];
  readonly placed: string[];
  readonly queuedUnits: Map<string, number>;
  readonly unitSpend: number;
  readonly structuresAt: (tick: number) => string[];
}

function unitCost(house: string, unitId: string): number {
  const base = defs.unit(unitId)?.def.cost ?? 0;
  const modifier = data.factions.get(house)?.modifiers.unitCost ?? 1000;
  return Math.round((base * modifier) / 1000);
}

function tally(
  house: string,
  log: readonly LoggedCommand[],
): Pick<HouseRun, "placed" | "queuedUnits" | "unitSpend"> {
  const placed: string[] = [];
  const queuedUnits = new Map<string, number>();
  let unitSpend = 0;
  for (const { command } of log) {
    if (command.type === "placeStructure") placed.push(command.structureId);
    if (command.type !== "queueUnit") continue;
    queuedUnits.set(command.unitId, (queuedUnits.get(command.unitId) ?? 0) + 1);
    unitSpend += unitCost(house, command.unitId);
  }
  return { placed, queuedUnits, unitSpend };
}

function opponentOf(house: string): string {
  return house === "meridian" ? "tessarine" : "meridian";
}

export function playHouse(house: string, seed = 42): HouseRun {
  const sim = createSimFromInit({
    type: "init",
    level: "level-01",
    factions: [house, opponentOf(house)],
    seed,
  });
  const commander = createCommander(sim, defs, HOUSE_SCRIPTS[house]);
  const snapshots = new Map<number, string[]>();
  let outcome: HouseRun["outcome"] = "running";
  let endTick = RUN_LIMIT_TICKS;
  for (let tick = 0; tick < RUN_LIMIT_TICKS && outcome === "running"; tick++) {
    if (tick % SNAPSHOT_EVERY === 0) snapshots.set(tick, commander.view.structureNames());
    for (const event of commander.step()) {
      if (event.type !== "victory" && event.type !== "defeat") continue;
      outcome = event.type;
      endTick = tick;
    }
  }
  return {
    outcome,
    endTick,
    firstArmyTick: commander.firstArmyTick(),
    rejections: commander.rejections,
    structuresAt: (tick) => snapshots.get(tick) ?? [],
    ...tally(house, sim.log),
  };
}
