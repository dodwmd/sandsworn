import { chebyshev } from "./distance";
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

const ARRIVED_TILES = 3;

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
    (best, p) => (best === undefined || chebyshev(from, p) < chebyshev(from, best) ? p : best),
    undefined,
  );
}

interface Turn {
  snapshot: AiSnapshot;
  config: EnemyConfig;
  memory: AiMemory;
  wave: WaveMemory;
}

function withWave(turn: Turn, change: Partial<WaveMemory>): AiMemory {
  return { ...turn.memory, wave: { ...turn.wave, ...change } };
}

function retreatCommands(turn: Turn, survivors: OwnedUnit[]): AiCommand[] {
  const home = homePoint(turn.snapshot, turn.config);
  return home === undefined ? [] : attackMoveTo(survivors, home);
}

function isOwnField({ snapshot, config }: Turn, field: Point): boolean {
  const radius = config.response?.defenceRadius ?? 0;
  return snapshot.structures.some((s) => chebyshev(s, field) <= radius);
}

function patrol(turn: Turn, idle: OwnedUnit[]): ResponsePlan {
  const fields = turn.snapshot.glintSites.filter((f) => !isOwnField(turn, f));
  if (fields.length === 0 || idle.length === 0) return { commands: [], memory: turn.memory };
  const field = fields[turn.wave.patrolStep % fields.length];
  return {
    commands: attackMoveTo(idle, field),
    memory: withWave(turn, { patrolStep: turn.wave.patrolStep + 1 }),
  };
}

function isParked(snapshot: AiSnapshot, unit: OwnedUnit): boolean {
  return snapshot.visibleEnemyStructures.some((s) => chebyshev(s, unit) <= ARRIVED_TILES);
}

function retarget(turn: Turn, survivors: OwnedUnit[]): ResponsePlan {
  const { snapshot, memory } = turn;
  const idle = survivors.filter((u) => u.activity === "idle");
  if (snapshot.visibleEnemyStructures.length === 0) return patrol(turn, idle);
  const moving = idle.filter((u) => !isParked(snapshot, u));
  const lead = moving.at(0);
  if (lead === undefined) return { commands: [], memory };
  const structure = nearest(lead, snapshot.visibleEnemyStructures);
  return { commands: structure === undefined ? [] : attackMoveTo(moving, structure), memory };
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
  const kept = survivors.map(({ id, defId }) => ({ id, defId }));
  const turn = {
    snapshot,
    config,
    memory: { ...memory, wave: { ...wave, units: kept } },
    wave: { ...wave, units: kept },
  };
  if (isLossPastThreshold(wave, survivors.length, response.retreatLossPercent)) {
    return { commands: retreatCommands(turn, survivors), memory: withWave(turn, { spent: true }) };
  }
  return retarget(turn, survivors);
}
