import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import type { LevelDef } from "../../../src/data/schema";
import { createDefLookup } from "../../../src/sim/defs";
import type { Sim } from "../../../src/sim/tick";
import { spawnShipped } from "./shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const WYRM_AT = { x: 20, y: 10 };
const PEAK_AT = { x: 30, y: 10 };
const PEAK_STRENGTH = 200;
const PLAYER = 0;
const WILD = -1;

export function withWarningRange(level: LevelDef, thousandths: number): LevelDef {
  return { ...level, wyrms: { ...level.wyrms, params: { warningRange: thousandths } } };
}

/** The wyrm hunts towards +x and ends its first tick 0.9 tile east of its start. */
export function warningsForAssetAt(sim: Sim, assetX: number): number {
  spawnShipped(sim, defs, "sandwyrm", { owner: WILD, ...WYRM_AT });
  spawnShipped(sim, defs, "power", { owner: PLAYER, x: assetX, y: WYRM_AT.y });
  sim.world.vibration.emit(PEAK_AT.x, PEAK_AT.y, PEAK_STRENGTH);
  const events = sim.step();
  return events.filter((event) => event.type === "wyrmWarning").length;
}
