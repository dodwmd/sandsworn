import { planEnemyCommands } from "../ai/enemy";
import { EMPTY_AI_MEMORY, type AiMemory, type EnemyConfig } from "../ai/types";
import type { GameData } from "../data/loader";
import type { LevelDef } from "../data/schema";
import { TICKS_PER_SECOND } from "../shared/tickRate";
import { Outcome } from "./battle";
import type { DefLookup } from "./defs";
import { enemyConfigFor } from "./enemyAiConfig";
import { buildAiSnapshot } from "./enemyAiSnapshot";
import type { AiView } from "./enemyAiView";
import type { Player } from "./world";
import type { Sim } from "./tick";

export const AI_THINK_INTERVAL_TICKS = TICKS_PER_SECOND;

interface Brain {
  readonly player: number;
  readonly config: EnemyConfig;
  readonly candidates: readonly string[];
  memory: AiMemory;
}

function think(sim: Sim, brain: Brain, view: AiView): void {
  const snapshot = buildAiSnapshot(view, brain.player);
  const plan = planEnemyCommands(snapshot, brain.config, sim.world.tick, brain.memory);
  brain.memory = plan.memory;
  for (const command of plan.commands) sim.submitGenerated(command, brain.player);
}

function brainFor(data: GameData, level: LevelDef, seat: Player): Brain {
  const config = enemyConfigFor(data, level, seat.factionId);
  const candidates = config.structures.map((structure) => structure.id);
  return { player: seat.id, config, candidates, memory: EMPTY_AI_MEMORY };
}

export interface EnemyAiSetup {
  readonly defs: DefLookup;
  readonly data: GameData;
  readonly level: LevelDef;
  readonly slabCost: number;
  readonly queueLimit: number;
}

export function installEnemyAi(
  sim: Sim,
  { defs, data, level, slabCost, queueLimit }: EnemyAiSetup,
): void {
  const brains = sim.world.players.filter((seat) => seat.isAI).map((s) => brainFor(data, level, s));
  if (brains.length === 0) return;
  const glintFields = level.glintFields.map(({ x, y }) => ({ x, y }));
  sim.systems.push((world) => {
    if (world.battle.outcome !== Outcome.Running) return;
    if (world.tick % AI_THINK_INTERVAL_TICKS !== 0) return;
    for (const brain of brains) {
      think(sim, brain, {
        world,
        defs,
        fog: sim.fog,
        glintFields,
        candidates: brain.candidates,
        slabCost,
        queueLimit,
      });
    }
  });
}
