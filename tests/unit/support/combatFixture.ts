import { rawGameContent } from "../../../src/data/content";
import multipliersJson from "../../../src/data/damageMultipliers.json";
import { loadDamageMultipliers, type DamageMultipliers } from "../../../src/data/damageMultipliers";
import { loadGameData, type GameData } from "../../../src/data/loader";
import type { StructureDef, WeaponDef } from "../../../src/data/schema";
import { installCombat } from "../../../src/sim/combat";
import { combatTable } from "../../../src/sim/combatTable";
import { createDefLookup } from "../../../src/sim/defs";
import { flierLookup } from "../../../src/sim/fliers";
import { footprintTable } from "../../../src/sim/footprints";
import { installMovement } from "../../../src/sim/movement";
import { Sim } from "../../../src/sim/tick";
import { defSpeedTable } from "../../../src/sim/unitSpeeds";
import { installVictory } from "../../../src/sim/victory";
import { createWorld, type Player, type SimEvent } from "../../../src/sim/world";
import { spawnShipped } from "./shippedData";

export const data = loadGameData(rawGameContent);
export const defs = createDefLookup(data);
export const ALERT_COOLDOWN_TICKS = 30;
export const multipliers = loadDamageMultipliers(multipliersJson);

export function playerOf(id: number, isAI: boolean): Player {
  return { id, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI };
}

const PLAYERS: Player[] = [playerOf(0, false), playerOf(1, true)];

export function withWeapon(unitId: string, patch: Partial<WeaponDef>): GameData {
  const unit = data.units.get(unitId);
  if (!unit?.weapon) throw new Error(`${unitId} has no weapon in shipped data`);
  const patched = { ...unit, weapon: { ...unit.weapon, ...patch } };
  return { ...data, units: new Map(data.units).set(unitId, patched) };
}

export function withStructure(structureId: string, patch: Partial<StructureDef>): GameData {
  const structure = data.structures.get(structureId);
  if (!structure) throw new Error(`${structureId} missing from shipped data`);
  const patched = { ...structure, ...patch };
  return { ...data, structures: new Map(data.structures).set(structureId, patched) };
}

export interface CombatRig {
  readonly sim: Sim;
  spawn(id: string, owner: number, x: number, y: number): number;
  hp(id: number): number;
  run(ticks: number): SimEvent[];
}

export function combatRig(
  gameData: GameData = data,
  players: readonly Player[] = PLAYERS,
  damageTable: DamageMultipliers = multipliers,
): CombatRig {
  const sim = new Sim(createWorld({ width: 32, height: 32, seed: 7, players }));
  installMovement(
    sim,
    defSpeedTable(gameData, defs),
    footprintTable(gameData, defs),
    flierLookup(defs),
  );
  installCombat(sim, combatTable(gameData, damageTable), ALERT_COOLDOWN_TICKS);
  installVictory(sim);
  return {
    sim,
    spawn: (id, owner, x, y) => spawnShipped(sim, defs, id, { owner, x, y }),
    hp: (id) => sim.world.store.hp[id],
    run: (ticks) => Array.from({ length: ticks }, () => sim.step()).flat(),
  };
}

export function eventsOf(events: readonly SimEvent[], type: SimEvent["type"]): SimEvent[] {
  return events.filter((event) => event.type === type);
}
