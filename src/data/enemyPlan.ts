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

export function idsFor(list: IdListPerFaction, faction: string): string[] | undefined {
  if (Array.isArray(list)) return list;
  return Object.hasOwn(list, faction) ? list[faction] : undefined;
}

function listFor(list: IdListPerFaction, faction: string, missing: string): string[] {
  const found = idsFor(list, faction);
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

export interface PlannedSurplus {
  bankThreshold: number;
  maxSpareUnits: number;
  units: string[];
}

export function enemySurplus(level: LevelDef, faction: string): PlannedSurplus | undefined {
  const surplus = level.enemy.surplus;
  if (surplus === undefined) return undefined;
  const { bankThreshold, maxSpareUnits } = surplus;
  return {
    bankThreshold,
    maxSpareUnits,
    units: listFor(surplus.units, faction, "no surplus units"),
  };
}

export interface PlannedRestraint {
  sightRadius: number;
  fallbackTick: number;
  probe?: { tick: number; units: string[] };
  defence?: { structure: string; max: number };
}

export function enemyRestraint(level: LevelDef, faction: string): PlannedRestraint | undefined {
  const restraint = level.enemy.restraint;
  if (restraint === undefined) return undefined;
  const { sightRadius, fallbackTick, defence, probe } = restraint;
  return {
    sightRadius,
    fallbackTick,
    ...(defence === undefined ? {} : { defence }),
    ...(probe === undefined
      ? {}
      : { probe: { tick: probe.tick, units: listFor(probe.units, faction, "no probe units") } }),
  };
}
