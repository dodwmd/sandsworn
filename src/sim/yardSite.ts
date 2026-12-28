import type { FactionDef } from "../data/schema";
import type { DefLookup } from "./defs";
import type { Player } from "./world";

export interface YardSite {
  readonly seat: Player;
  readonly faction: FactionDef;
  readonly yard: NonNullable<ReturnType<DefLookup["structure"]>>;
  readonly at: { readonly x: number; readonly y: number };
}
