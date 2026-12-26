import { describe, expect, it } from "vitest";
import { ONE } from "../../src/sim/fixed";
import { makeSim, order, unit } from "./support/orderFixture";
import type { Sim } from "../../src/sim/tick";

const COLUMN = 1000;
const STRIP_WIDTH = 1100;
const TICKS = 200;
const VISITS_PER_UNIT = 8;
const P99_BUDGET_MS = 25;

interface Run {
  readonly visits: number[];
  readonly millis: number[];
}

function buildColumn(): Sim {
  const sim = makeSim(ONE, STRIP_WIDTH, 3);
  const ids = Array.from({ length: COLUMN }, (_, x) => unit(sim, x, 1));
  order(sim, { type: "move", unitIds: ids, x: STRIP_WIDTH - 5, y: 1 });
  return sim;
}

function runColumn(): Run {
  const sim = buildColumn();
  const { paths } = sim.world;
  const original = paths.exhausted.bind(paths);
  let calls = 0;
  paths.exhausted = (id: number): boolean => {
    calls++;
    return original(id);
  };
  const run: Run = { visits: [], millis: [] };
  for (let tick = 0; tick < TICKS; tick++) {
    calls = 0;
    const start = performance.now();
    sim.step();
    run.millis.push(performance.now() - start);
    run.visits.push(calls);
  }
  return run;
}

function percentile(values: readonly number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * share)];
}

describe("a long single-file column", () => {
  const run = runColumn();

  it("visits chain nodes in a number linear in the column length", () => {
    expect(Math.max(...run.visits)).toBeLessThan(VISITS_PER_UNIT * COLUMN);
  });

  it("ticks well inside the 50 ms budget", () => {
    expect(percentile(run.millis, 0.99)).toBeLessThan(P99_BUDGET_MS);
  });
});
