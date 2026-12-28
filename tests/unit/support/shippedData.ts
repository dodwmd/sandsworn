import type { GameData } from "../../../src/data/loader";
import type { FactionDef, LevelDef, StormDef } from "../../../src/data/schema";
import { EntityKind, type DefLookup } from "../../../src/sim/defs";
import { fromInt } from "../../../src/sim/fixed";
import type { Sim } from "../../../src/sim/tick";
import { spawnEntity } from "../../../src/sim/world";

export function requireLevel(data: GameData, id: string): LevelDef {
  const level = data.levels.get(id);
  if (!level) throw new Error(`${id} missing from shipped data`);
  return level;
}

export function requireFaction(data: GameData, id: string): FactionDef {
  const faction = data.factions.get(id);
  if (!faction) throw new Error(`${id} missing from shipped data`);
  return faction;
}

export function withoutWyrms(level: LevelDef): LevelDef {
  return { ...level, wyrms: { ...level.wyrms, count: 0, spawn: [] } };
}

export function withStorms(level: LevelDef, storms: StormDef[]): LevelDef {
  return { ...level, storms };
}

export function withUnitBuildTime(data: GameData, unitId: string, buildTime: number): GameData {
  const unit = data.units.get(unitId);
  if (!unit) throw new Error(`${unitId} missing from shipped data`);
  return { ...data, units: new Map(data.units).set(unitId, { ...unit, buildTime }) };
}

export function spawnShipped(
  sim: Sim,
  defs: DefLookup,
  id: string,
  { owner, x, y }: { owner: number; x: number; y: number },
): number {
  const structure = defs.structure(id);
  const entry = structure ?? defs.unit(id);
  if (!entry) throw new Error(`shipped data has no definition '${id}'`);
  return spawnEntity(sim.world, {
    def: entry.index,
    kind: structure ? EntityKind.structure : EntityKind.unit,
    owner,
    x: fromInt(x),
    y: fromInt(y),
    hp: entry.def.hp,
  });
}
