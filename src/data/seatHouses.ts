import type { GameData } from "./gameData";
import { OPPOSITE_FACTION, type FactionDef, type LevelDef } from "./schema";

export type Seat = "player" | "enemy";

export function housesFor(data: GameData, level: LevelDef, seat: Seat): FactionDef[] {
  const all = [...data.factions.values()];
  if (seat === "player" || level.enemy.faction === OPPOSITE_FACTION) return all;
  return all.filter((house) => house.id === level.enemy.faction);
}
