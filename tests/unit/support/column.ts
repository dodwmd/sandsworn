import { ONE } from "../../../src/sim/fixed";
import type { Sim } from "../../../src/sim/tick";
import { makeSim, order, unit } from "./orderFixture";

const COLUMN = 1000;
const STRIP_MARGIN = 100;
const STRIP_HEIGHT = 3;
const GOAL_MARGIN = 5;

export function buildColumn(length = COLUMN): Sim {
  const stripWidth = length + STRIP_MARGIN;
  const sim = makeSim(ONE, stripWidth, STRIP_HEIGHT);
  const ids = Array.from({ length }, (_, x) => unit(sim, x, 1));
  order(sim, { type: "move", unitIds: ids, x: stripWidth - GOAL_MARGIN, y: 1 });
  return sim;
}

export function buildJammedColumn(length = COLUMN): Sim {
  const sim = makeSim(ONE, length + STRIP_MARGIN, 1);
  const ids = Array.from({ length }, (_, x) => unit(sim, x, 0));
  unit(sim, length, 0, 1);
  order(sim, { type: "move", unitIds: ids, x: length + GOAL_MARGIN, y: 0 });
  return sim;
}
