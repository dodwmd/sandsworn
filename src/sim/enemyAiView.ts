import type { Point } from "../ai/types";
import type { DefLookup } from "./defs";
import type { Fog } from "./fog";
import type { World } from "./world";

export interface AiView {
  readonly world: World;
  readonly defs: DefLookup;
  readonly fog: Fog | undefined;
  readonly glintFields: readonly Point[];
  readonly candidates: readonly string[];
  readonly slabCost: number;
  readonly queueLimit: number;
}
