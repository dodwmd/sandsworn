import { OPPOSITE_FACTION, type LevelDef } from "./schema";

type IdListPerFaction = LevelDef["enemy"]["buildOrder"];

export interface PlannedWave {
  tick: number;
  units: string[];
}

export function oppositeNeedsOneOther(found: number): string {
  return `'${OPPOSITE_FACTION}' needs exactly one other faction, found ${String(found)}`;
}

export function resolveEnemyFaction(
  level: LevelDef,
  playerFaction: string,
  factionIds: Iterable<string>,
): string {
  if (level.enemy.faction !== OPPOSITE_FACTION) return level.enemy.faction;
  const roster = [...factionIds];
  if (!roster.includes(playerFaction)) {
    throw new Error(`player faction '${playerFaction}' is not in the roster`);
  }
  const others = roster.filter((id) => id !== playerFaction);
  if (others.length !== 1) {
    throw new Error(oppositeNeedsOneOther(others.length));
  }
  return others[0];
}

function listFor(list: IdListPerFaction, faction: string, missing: string): string[] {
  if (Array.isArray(list)) return list;
  const found = Object.hasOwn(list, faction) ? list[faction] : undefined;
  if (found === undefined) throw new Error(`${missing} for faction '${faction}'`);
  return found;
}

export function enemyBuildOrder(level: LevelDef, faction: string): string[] {
  return listFor(level.enemy.buildOrder, faction, "no build order");
}

export function enemyWaves(level: LevelDef, faction: string): PlannedWave[] {
  return level.enemy.waves.map((wave) => ({
    tick: wave.tick,
    units: listFor(wave.units, faction, "no units"),
  }));
}
