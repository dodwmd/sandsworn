import type { ProductionRules } from "../data/rules";
import type { DefLookup } from "./defs";
import type { Player, World } from "./world";

export interface ProductionContext {
  readonly world: World;
  readonly defs: DefLookup;
  readonly rules: ProductionRules;
}

export function playerOf(world: World, id: number): Player | undefined {
  return world.players.find((candidate) => candidate.id === id);
}
