import type { UnitDef } from "../data/schema";
import { ONE } from "./fixed";

const THOUSANDTHS = 1000;

export function unitSpeedTable(units: ReadonlyMap<string, Pick<UnitDef, "speed">>): Int32Array {
  return Int32Array.from(units.values(), ({ speed }) => Math.floor((speed * ONE) / THOUSANDTHS));
}
