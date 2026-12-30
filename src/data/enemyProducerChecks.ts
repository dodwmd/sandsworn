import type { GameData, Report } from "./gameData";
import { idsFor } from "./enemyPlan";
import type { FactionDef, LevelDef } from "./schema";
import { housesFor } from "./seatHouses";

interface HouseScope {
  readonly data: GameData;
  readonly level: LevelDef;
  readonly house: FactionDef;
  readonly path: string;
  readonly report: Report;
}

function ownedStructureIds({ data, level, house }: HouseScope): Set<string> {
  const yards = house.structures.filter((id) => data.structures.get(id)?.function === "yard");
  const starting = level.startingStructures.enemy.map((entry) => entry.structure);
  return new Set([...yards, ...starting, ...(idsFor(level.enemy.buildOrder, house.id) ?? [])]);
}

function producibleUnitIds(scope: HouseScope): Set<string> {
  const produced = [...ownedStructureIds(scope)].flatMap(
    (id) => scope.data.structures.get(id)?.produces ?? [],
  );
  return new Set(produced);
}

function checkUnitList(scope: HouseScope, producible: Set<string>, units: readonly string[]): void {
  for (const unit of new Set(units)) {
    if (producible.has(unit) || !scope.data.units.has(unit)) continue;
    scope.report(
      `${scope.path}: '${unit}' has no producer in the build order or starting structures of '${scope.house.id}'`,
    );
  }
}

function checkHouse(scope: HouseScope): void {
  const { level, path, house } = scope;
  const producible = producibleUnitIds(scope);
  level.enemy.waves.forEach((wave, w) => {
    const units = idsFor(wave.units, house.id) ?? [];
    checkUnitList({ ...scope, path: `${path}.enemy.waves[${String(w)}].units` }, producible, units);
  });
  const { surplus, restraint } = level.enemy;
  if (surplus !== undefined) {
    const units = idsFor(surplus.units, house.id) ?? [];
    checkUnitList({ ...scope, path: `${path}.enemy.surplus.units` }, producible, units);
  }
  if (restraint?.probe !== undefined) {
    const units = idsFor(restraint.probe.units, house.id) ?? [];
    const probePath = `${path}.enemy.restraint.probe.units`;
    checkUnitList({ ...scope, path: probePath }, producible, units);
  }
}

export function checkEnemyProducers(data: GameData, levels: LevelDef[], report: Report): void {
  levels.forEach((level, i) => {
    for (const house of housesFor(data, level, "enemy")) {
      checkHouse({ data, level, house, path: `levels[${String(i)}]`, report });
    }
  });
}
