import type { FactionDef, LevelDef, StoryBeat, StructureDef, UnitDef } from "./schema";

export interface GameData {
  factions: ReadonlyMap<string, FactionDef>;
  structures: ReadonlyMap<string, StructureDef>;
  units: ReadonlyMap<string, UnitDef>;
  levels: ReadonlyMap<string, LevelDef>;
  story: ReadonlyMap<string, StoryBeat>;
}

export type Report = (message: string) => void;
