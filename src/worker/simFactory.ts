import { rawGameContent } from "../data/content";
import { loadGameData, type GameData } from "../data/loader";
import type { LevelDef } from "../data/schema";
import type { InitMessage } from "../game/protocol";
import { installGameSystems } from "../sim/gameSystems";
import { createLevelWorld } from "../sim/levelWorld";
import { Sim } from "../sim/tick";

let content: GameData | undefined;

function gameData(): GameData {
  content ??= loadGameData(rawGameContent);
  return content;
}

export function createSimFromLevel(init: InitMessage, level: LevelDef): Sim {
  const data = gameData();
  const sim = new Sim(createLevelWorld(data, level, init));
  installGameSystems(sim, data, level);
  return sim;
}

export function createSimFromInit(init: InitMessage): Sim {
  const data = gameData();
  const level = data.levels.get(init.level);
  if (!level) throw new Error(`unknown level '${init.level}'`);
  const unknown = init.factions.find((id) => !data.factions.has(id));
  if (unknown !== undefined) throw new Error(`unknown faction '${unknown}'`);
  return createSimFromLevel(init, level);
}
