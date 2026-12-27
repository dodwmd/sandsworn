import { rawGameContent } from "../../../src/data/content";
import { loadGameData, type GameData } from "../../../src/data/loader";
import type { LevelDef } from "../../../src/data/schema";
import { createDefLookup } from "../../../src/sim/defs";
import { requireLevel } from "./shippedData";

export const data: GameData = loadGameData(rawGameContent);
export const defs = createDefLookup(data);
export const shippedLevel: LevelDef = requireLevel(data, "level-01");

const WIDTH = 24;
const HEIGHT = 16;

export const asymmetricMap = {
  width: WIDTH,
  height: HEIGHT,
  tiles: Array.from({ length: WIDTH * HEIGHT }, () => "rock" as const),
};

export const asymmetricLevel: LevelDef = {
  ...shippedLevel,
  id: "asymmetric",
  startingSupplies: 777,
  map: asymmetricMap,
  playerStart: { x: 3, y: 5 },
  startingSlabs: [
    { x: 2, y: 4, w: 5, h: 4 },
    { x: 14, y: 8, w: 5, h: 5 },
  ],
  enemy: { ...shippedLevel.enemy, faction: "opposite", start: { x: 15, y: 9 } },
  wyrms: { ...shippedLevel.wyrms, count: 0, spawn: [] },
};

export function yardIdOf(factionId: string): string {
  const faction = data.factions.get(factionId);
  const id = faction?.structures.find((s) => data.structures.get(s)?.function === "yard");
  if (id === undefined) throw new Error(`no yard for ${factionId}`);
  return id;
}
