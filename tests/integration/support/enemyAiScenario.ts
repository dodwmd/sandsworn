import type { LoggedCommand } from "../../../src/sim/commands";
import { EntityKind } from "../../../src/sim/defs";
import { toInt } from "../../../src/sim/fixed";
import { hashWorld } from "../../../src/sim/hash";
import type { SimEvent } from "../../../src/sim/world";
import { createSimFromLevel } from "../../../src/worker/simFactory";
import { aiLevel, defs } from "../../unit/support/enemyAiFixture";

const AI_RUN_TICKS = 250;

interface TimedEvent {
  readonly tick: number;
  readonly event: SimEvent;
}

export interface AiRun {
  readonly generatedLog: LoggedCommand[];
  readonly humanLog: LoggedCommand[];
  readonly events: TimedEvent[];
  readonly hashes: string[];
  readonly structuresOf: (owner: number) => { defId: string; x: number; y: number }[];
}

export function runEnemyAi(factions: readonly string[], seed: number): AiRun {
  const sim = createSimFromLevel({ type: "init", level: aiLevel.id, factions, seed }, aiLevel);
  const events: TimedEvent[] = [];
  const hashes: string[] = [];
  for (let tick = 0; tick < AI_RUN_TICKS; tick++) {
    for (const event of sim.step()) events.push({ tick, event });
    hashes.push(hashWorld(sim.world));
  }
  const { store } = sim.world;
  const structuresOf = (owner: number): { defId: string; x: number; y: number }[] =>
    [...store.alive()]
      .filter((id) => store.owner[id] === owner && store.kind[id] === EntityKind.structure)
      .map((id) => ({
        defId: defs.structureAt(store.def[id])?.id ?? "?",
        x: toInt(store.x[id]),
        y: toInt(store.y[id]),
      }));
  return { generatedLog: sim.generatedLog, humanLog: sim.log, events, hashes, structuresOf };
}
