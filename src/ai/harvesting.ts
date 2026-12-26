import { planUnitQueue } from "./production";
import type { AiCommand, AiSnapshot, EnemyConfig, OwnedUnit, Point } from "./types";

const HARVESTER = "harvester";

function squaredDistance(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

function nearestGlint(from: Point, sites: Point[]): Point | undefined {
  let best: Point | undefined;
  for (const site of sites) {
    if (best === undefined || squaredDistance(from, site) < squaredDistance(from, best))
      best = site;
  }
  return best;
}

function isHarvester(unit: OwnedUnit, config: EnemyConfig): boolean {
  return config.units.some((u) => u.id === unit.defId && u.class === HARVESTER);
}

export function planHarvestOrders(snapshot: AiSnapshot, config: EnemyConfig): AiCommand[] {
  return snapshot.units.flatMap((unit) => {
    if (unit.activity !== "idle" || !isHarvester(unit, config)) return [];
    const glint = nearestGlint(unit, snapshot.glintSites);
    if (glint === undefined) return [];
    return [{ type: "harvest", unitIds: [unit.id], x: glint.x, y: glint.y }];
  });
}

export function planHarvesterQueue(snapshot: AiSnapshot, config: EnemyConfig): AiCommand[] {
  const exists = snapshot.units.some((u) => isHarvester(u, config));
  if (exists || snapshot.pendingUnits.includes(HARVESTER)) return [];
  return planUnitQueue(snapshot, config, HARVESTER);
}
