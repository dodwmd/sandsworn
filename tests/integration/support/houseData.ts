import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import { createDefLookup } from "../../../src/sim/defs";
import { requireLevel } from "../../unit/support/shippedData";

export const data = loadGameData(rawGameContent);
export const defs = createDefLookup(data);
export const level01 = requireLevel(data, "level-01");
