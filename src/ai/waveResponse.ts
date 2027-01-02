import { isLossPastThreshold, survivorsOf } from "./waveMemory";
import type {
  AiCommand,
  AiMemory,
  AiSnapshot,
  EnemyConfig,
  OwnedUnit,
  Point,
  WaveMemory,
} from "./types";

export interface ResponsePlan {
  commands: AiCommand[];
  memory: AiMemory;
}

function distance(a: Point, b: Point): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

function homePoint(snapshot: AiSnapshot, config: EnemyConfig): Point | undefined {
  const yards = config.structures.filter((s) => s.function === "yard").map((s) => s.id);
  return snapshot.structures.find((s) => yards.includes(s.defId)) ?? snapshot.structures.at(0);
}

function attackMoveTo(units: readonly OwnedUnit[], at: Point): AiCommand[] {
  if (units.length === 0) return [];
  return [{ type: "attackMove", unitIds: units.map((u) => u.id), x: at.x, y: at.y }];
}

function nearest(from: Point, points: readonly Point[]): Point | undefined {
  return points.reduce<Point | undefined>(
    (best, p) => (best === undefined || distance(from, p) < distance(from, best) ? p : best),
    undefined,
  );
}

function withWave(memory: AiMemory, wave: WaveMemory, change: Partial<WaveMemory>): AiMemory {
  return { ...memory, wave: { ...wave, ...change } };
}

function retreat(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  memory: AiMemory,
  wave: WaveMemory,
  survivors: OwnedUnit[],
): ResponsePlan {
  const home = homePoint(snapshot, config);
  return {
    commands: home === undefined ? [] : attackMoveTo(survivors, home),
    memory: withWave(memory, wave, { spent: true }),
  };
}

function patrol(snapshot: AiSnapshot, memory: AiMemory, wave: WaveMemory, idle: OwnedUnit[]) {
  const { glintSites } = snapshot;
  if (glintSites.length === 0) return { commands: [], memory };
  const field = glintSites[wave.patrolStep % glintSites.length];
  return {
    commands: attackMoveTo(idle, field),
    memory: withWave(memory, wave, { patrolStep: wave.patrolStep + 1 }),
  };
}

function retarget(
  snapshot: AiSnapshot,
  memory: AiMemory,
  wave: WaveMemory,
  survivors: OwnedUnit[],
): ResponsePlan {
  const idle = survivors.filter((u) => u.activity === "idle");
  const lead = idle.at(0);
  if (lead === undefined) return { commands: [], memory };
  const structure = nearest(lead, snapshot.visibleEnemyStructures);
  if (structure === undefined) return patrol(snapshot, memory, wave, idle);
  return { commands: attackMoveTo(idle, structure), memory };
}

export function planWaveResponse(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  memory: AiMemory,
): ResponsePlan {
  const { response } = config;
  const wave = memory.wave;
  if (response === undefined || wave === undefined || wave.spent) return { commands: [], memory };
  const survivors = survivorsOf(snapshot, wave);
  if (isLossPastThreshold(wave, survivors.length, response.retreatLossPercent)) {
    return retreat(snapshot, config, memory, wave, survivors);
  }
  return retarget(snapshot, memory, wave, survivors);
}
