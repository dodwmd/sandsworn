import factions from "./factions.json";
import level01 from "./levels/level-01.json";
import story01 from "./story/level-01.json";
import structures from "./structures.json";
import units from "./units.json";

export const rawGameContent: unknown = {
  factions,
  structures,
  units,
  levels: [level01],
  story: story01,
};
