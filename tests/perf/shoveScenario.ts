import { ONE } from "../../src/sim/fixed";
import type { Sim } from "../../src/sim/tick";
import { makeSim, order, unit } from "../unit/support/orderFixture";

const MAP = 96;
const GOAL = { x: 90, y: 90 };
const SPACING = 3;
const SPACED_COLUMNS = 20;
const SPACED_ROWS = 10;
const BLOB_WIDTH = 20;
const BLOB_HEIGHT = 30;
const BLOB_ORIGIN = { x: 20, y: 20 };
const BLOB_INNER = { from: 5, toX: 15, toY: 25 };

function fenceGoal(sim: Sim): void {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const wall = unit(sim, GOAL.x + dx, GOAL.y + dy);
      order(sim, { type: "holdPosition", unitIds: [wall] });
    }
  }
}

export function buildSpacedUnitsToEnclosedGoal(): Sim {
  const sim = makeSim(ONE, MAP);
  fenceGoal(sim);
  const ids: number[] = [];
  for (let row = 0; row < SPACED_ROWS; row++) {
    for (let column = 0; column < SPACED_COLUMNS; column++) {
      ids.push(unit(sim, 2 + column * SPACING, 2 + row * SPACING));
    }
  }
  order(sim, { type: "move", unitIds: ids, x: GOAL.x, y: GOAL.y });
  return sim;
}

export function buildBlobToEnclosedGoal(): Sim {
  const sim = makeSim(ONE, MAP);
  fenceGoal(sim);
  const inner: number[] = [];
  for (let y = 0; y < BLOB_HEIGHT; y++) {
    for (let x = 0; x < BLOB_WIDTH; x++) {
      const id = unit(sim, BLOB_ORIGIN.x + x, BLOB_ORIGIN.y + y);
      const isInner =
        x >= BLOB_INNER.from && x < BLOB_INNER.toX && y >= BLOB_INNER.from && y < BLOB_INNER.toY;
      if (isInner) inner.push(id);
    }
  }
  order(sim, { type: "move", unitIds: inner, x: GOAL.x, y: GOAL.y });
  return sim;
}
