import type { GameData, Report } from "./gameData";
import { MAX_STARTING_UNITS_PER_SIDE } from "./limits";
import { OPPOSITE_FACTION, type FactionDef, type LevelDef, type StartingUnit } from "./schema";
import { resolveStartingUnit } from "./startingUnits";

type Seat = "player" | "enemy";

interface SeatCheck {
  readonly data: GameData;
  readonly path: string;
  readonly houses: FactionDef[];
  readonly report: Report;
}

function housesFor(data: GameData, level: LevelDef, seat: Seat): FactionDef[] {
  const all = [...data.factions.values()];
  if (seat === "player" || level.enemy.faction === OPPOSITE_FACTION) return all;
  return all.filter((house) => house.id === level.enemy.faction);
}

function describeMissing(entry: StartingUnit, house: FactionDef): string {
  if ("role" in entry) return `faction '${house.id}' has no unit for role '${entry.role}'`;
  return `unit '${entry.unit}' is not fielded by faction '${house.id}'`;
}

function checkEntry(check: SeatCheck, entry: StartingUnit, index: number): void {
  const label = `${check.path}[${String(index)}]`;
  if ("unit" in entry && !check.data.units.has(entry.unit)) {
    check.report(`${label}: unit '${entry.unit}' is not a unit`);
    return;
  }
  for (const house of check.houses) {
    if (!resolveStartingUnit(check.data, house, entry)) {
      check.report(`${label}: ${describeMissing(entry, house)}`);
    }
  }
}

function harvestersFor(check: SeatCheck, entries: StartingUnit[], house: FactionDef): number {
  return entries.reduce((sum, entry) => {
    const unit = resolveStartingUnit(check.data, house, entry);
    return unit?.class === "harvester" ? sum + entry.count : sum;
  }, 0);
}

function checkTotals(check: SeatCheck, entries: StartingUnit[]): void {
  const total = entries.reduce((sum, entry) => sum + entry.count, 0);
  if (total > MAX_STARTING_UNITS_PER_SIDE) {
    check.report(
      `${check.path}: ${String(total)} units exceed the limit of ${String(MAX_STARTING_UNITS_PER_SIDE)}`,
    );
  }
  if (check.houses.some((house) => harvestersFor(check, entries, house) < 1)) {
    check.report(`${check.path}: needs at least 1 harvester`);
  }
}

function checkSeat(
  data: GameData,
  level: LevelDef,
  seat: Seat,
  where: string,
  report: Report,
): void {
  const check = {
    data,
    path: `${where}.startingUnits.${seat}`,
    houses: housesFor(data, level, seat),
    report,
  };
  const entries = level.startingUnits[seat];
  entries.forEach((entry, index) => {
    checkEntry(check, entry, index);
  });
  checkTotals(check, entries);
}

export function checkStartingUnits(data: GameData, levels: LevelDef[], report: Report): void {
  levels.forEach((level, i) => {
    checkSeat(data, level, "player", `levels[${String(i)}]`, report);
    checkSeat(data, level, "enemy", `levels[${String(i)}]`, report);
  });
}
