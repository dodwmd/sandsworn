import { ONE } from "../../../src/sim/fixed";
import type { Sim } from "../../../src/sim/tick";
import { makeSim, order, unit } from "./orderFixture";

export const COLUMN = 1000;
const STRIP_WIDTH = 1100;
const STRIP_HEIGHT = 3;
const GOAL_MARGIN = 5;

export function buildColumn(): Sim {
  const sim = makeSim(ONE, STRIP_WIDTH, STRIP_HEIGHT);
  const ids = Array.from({ length: COLUMN }, (_, x) => unit(sim, x, 1));
  order(sim, { type: "move", unitIds: ids, x: STRIP_WIDTH - GOAL_MARGIN, y: 1 });
  return sim;
}
