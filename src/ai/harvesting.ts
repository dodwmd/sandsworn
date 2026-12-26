import { planUnitQueue } from "./production";
import type { AiCommand, AiSnapshot, EnemyConfig, OwnedUnit, Point } from "./types";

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

function harvesterDefId(config: EnemyConfig): string | undefined {
  return config.units.find((u) => u.class === "harvester")?.id;
}

function isHarvester(unit: OwnedUnit, config: EnemyConfig): boolean {
  return unit.defId === harvesterDefId(config);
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
  const harvester = harvesterDefId(config);
  if (harvester === undefined) return [];
  const exists = snapshot.units.some((u) => isHarvester(u, config));
  if (exists || snapshot.pendingUnits.some((p) => p.defId === harvester)) return [];
  return planUnitQueue(snapshot, config, harvester);
}
