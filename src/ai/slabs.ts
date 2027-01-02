import { availableSupplies } from "./budget";
import { missingEntries, ownsAll } from "./buildOrder";
import type { AiCommand, AiSnapshot, EnemyConfig, Point } from "./types";

interface Wanted {
  readonly cost: number;
  readonly tile: Point;
}

function wantedSlab(snapshot: AiSnapshot, config: EnemyConfig): Wanted | undefined {
  for (const id of missingEntries(snapshot, config)) {
    const def = config.structures.find((s) => s.id === id);
    const tile = snapshot.slabSites[id];
    const lacksSite = snapshot.unplaceableStructures.includes(id);
    if (def && tile && lacksSite && ownsAll(snapshot, def.requires))
      return { cost: def.cost, tile };
  }
  return undefined;
}

export function planSlabs(snapshot: AiSnapshot, config: EnemyConfig): AiCommand[] {
  const wanted = wantedSlab(snapshot, config);
  if (wanted === undefined) return [];
  if (availableSupplies(snapshot) - snapshot.slabCost < wanted.cost) return [];
  return [{ type: "placeSlab", player: snapshot.player, ...wanted.tile }];
}
