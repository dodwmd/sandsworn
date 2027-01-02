import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import { Outcome } from "../../../src/sim/battle";
import type { LoggedCommand } from "../../../src/sim/commands";
import { createDefLookup, EntityKind } from "../../../src/sim/defs";
import { hashWorld } from "../../../src/sim/hash";
import type { Sim } from "../../../src/sim/tick";
import type { SimEvent } from "../../../src/sim/world";
import { createSimFromInit } from "../../../src/worker/simFactory";

const HUMAN = 0;
const ENEMY = 1;
const VERDICTS = new Set(["victory", "defeat"]);

const defs = createDefLookup(loadGameData(rawGameContent));

export interface Counts {
  readonly structures: Record<string, number>;
  readonly units: Record<string, number>;
  readonly enemyStructures: number;
}

export interface Run {
  readonly sim: Sim;
  readonly script: readonly LoggedCommand[];
  readonly rejections: SimEvent[];
  readonly verdicts: SimEvent[];
  submitted: number;
  endedAt: number | undefined;
}

export function startRun(script: readonly LoggedCommand[], seed: number): Run {
  const factions = ["meridian", "tessarine"];
  const sim = createSimFromInit({ type: "init", level: "level-01", factions, seed });
  return { sim, script, rejections: [], verdicts: [], submitted: 0, endedAt: undefined };
}

function submitDue(run: Run): void {
  const { sim, script } = run;
  while (run.submitted < script.length && script[run.submitted].tick === sim.world.tick) {
    const { command, player } = script[run.submitted++];
    sim.submit(command, player);
  }
}

function collect(run: Run, events: readonly SimEvent[]): void {
  for (const event of events) {
    if (event.type === "commandRejected" && event.player === HUMAN) run.rejections.push(event);
    if (VERDICTS.has(event.type)) run.verdicts.push(event);
  }
}

function isRunning(sim: Sim): boolean {
  return sim.world.battle.outcome === Outcome.Running;
}

export function advanceTo(run: Run, tick: number): void {
  const { sim } = run;
  while (sim.world.tick < tick && isRunning(sim)) {
    submitDue(run);
    collect(run, sim.step());
    if (!isRunning(sim)) run.endedAt = sim.world.tick;
  }
}

export function hashOf(run: Run): string {
  return hashWorld(run.sim.world);
}

function tally(keys: Iterable<string | undefined>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const key of keys) {
    if (key !== undefined) counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

function defIdsOf(sim: Sim, owner: number, kind: number): (string | undefined)[] {
  const { store } = sim.world;
  return [...store.alive()]
    .filter((id) => store.owner[id] === owner && store.kind[id] === kind)
    .map((id) =>
      kind === EntityKind.structure
        ? defs.structureAt(store.def[id])?.id
        : defs.unitAt(store.def[id])?.id,
    );
}

export function countsOf(run: Run): Counts {
  const { sim } = run;
  return {
    structures: tally(defIdsOf(sim, HUMAN, EntityKind.structure)),
    units: tally(defIdsOf(sim, HUMAN, EntityKind.unit)),
    enemyStructures: defIdsOf(sim, ENEMY, EntityKind.structure).length,
  };
}
