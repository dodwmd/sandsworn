import factions from "../data/factions.json";
import level01 from "../data/levels/level-01.json";
import story01 from "../data/story/level-01.json";
import structures from "../data/structures.json";
import units from "../data/units.json";

export const rawGameContent: unknown = {
  factions,
  structures,
  units,
  levels: [level01],
  story: story01,
};
