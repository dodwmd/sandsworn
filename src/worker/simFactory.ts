import { rawGameContent } from "../data/content";
import { loadGameData, type GameData } from "../data/loader";
import type { LevelDef } from "../data/schema";
import type { InitMessage } from "../game/protocol";
import { createDefLookup } from "../sim/defs";
import { installFog } from "../sim/fogSystem";
import { installMovement } from "../sim/movement";
import { footprintTable } from "../sim/footprints";
import { sightTable } from "../sim/sight";
import { Sim } from "../sim/tick";
import { defSpeedTable } from "../sim/unitSpeeds";
import { createWorld, type Player } from "../sim/world";

let content: GameData | undefined;

function gameData(): GameData {
  content ??= loadGameData(rawGameContent);
  return content;
}

function playersFor(init: InitMessage, level: LevelDef): Player[] {
  return init.factions.map((factionId, id) => ({
    id,
    factionId,
    supplies: level.startingSupplies,
    powerProduced: 0,
    powerUsed: 0,
    isAI: id > 0,
  }));
}

export function createSimFromLevel(init: InitMessage, level: LevelDef): Sim {
  const { map } = level;
  if (!("tiles" in map)) throw new Error(`level '${level.id}' uses a generated map`);
  const sim = new Sim(
    createWorld({
      width: map.width,
      height: map.height,
      seed: init.seed,
      players: playersFor(init, level),
      tiles: map.tiles,
    }),
  );
  const data = gameData();
  const defs = createDefLookup(data);
  installMovement(sim, defSpeedTable(data, defs), footprintTable(data, defs));
  return sim;
}

export function createSimFromInit(init: InitMessage): Sim {
  const data = gameData();
  const level = data.levels.get(init.level);
  if (!level) throw new Error(`unknown level '${init.level}'`);
  const unknown = init.factions.find((id) => !data.factions.has(id));
  if (unknown !== undefined) throw new Error(`unknown faction '${unknown}'`);
  const sim = createSimFromLevel(init, level);
  installFog(sim, createDefLookup(data), sightTable(data));
  return sim;
}
