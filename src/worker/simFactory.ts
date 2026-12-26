import level01 from "../data/levels/level-01.json";
import { LevelDefSchema, type LevelDef } from "../data/schema";
import type { InitMessage } from "../game/protocol";
import { Sim } from "../sim/tick";
import { createWorld, type Player } from "../sim/world";

const levels = new Map<string, LevelDef>(
  [level01].map((raw) => {
    const level = LevelDefSchema.parse(raw);
    return [level.id, level];
  }),
);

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
  return new Sim(
    createWorld({
      width: map.width,
      height: map.height,
      seed: init.seed,
      players: playersFor(init, level),
      tiles: map.tiles,
    }),
  );
}

export function createSimFromInit(init: InitMessage): Sim {
  const level = levels.get(init.level);
  if (!level) throw new Error(`unknown level '${init.level}'`);
  return createSimFromLevel(init, level);
}
