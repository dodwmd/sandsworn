import { describe, expect, it } from "vitest";
import { MINING_HINT as SHIPPED_HINT } from "../../src/game/miningNotice";
import { moveIdleProblems, type MoveReport } from "../smoke/moveIdle.ts";
import {
  idleStartProblems,
  MINING_HINT,
  orderProblems,
  startingGlint,
  type StartReport,
} from "../smoke/startMining.ts";

const start: StartReport = {
  hint: MINING_HINT,
  glint: 1000,
  startingGlint: 1000,
  ownWorking: [],
};

describe("idle start verdicts", () => {
  it("passes when the hint shows, nothing worked and glint is untouched", () => {
    expect(idleStartProblems(start)).toEqual([]);
  });

  it("fails when a player harvester worked with no order", () => {
    expect(idleStartProblems({ ...start, ownWorking: [4] })).toEqual([
      "a player harvester worked before it was given any order",
    ]);
  });

  it("fails when glint moved or the hint is missing", () => {
    expect(idleStartProblems({ ...start, glint: 1200 })).toHaveLength(1);
    expect(idleStartProblems({ ...start, hint: "" })).toHaveLength(1);
  });

  it("reads the level's starting glint", () => {
    expect(startingGlint()).toBeGreaterThan(0);
  });
});

describe("the smoke's copy of the hint", () => {
  it("is the text the HUD really shows", () => {
    expect(MINING_HINT).toBe(SHIPPED_HINT);
  });
});

describe("harvest order verdicts", () => {
  it("passes for an order naming harvesters once the hint is gone", () => {
    expect(orderProblems({ type: "harvest", unitIds: [4], x: 1, y: 1 }, "")).toEqual([]);
  });

  it("fails without an order, with no unit named or with the hint still up", () => {
    expect(orderProblems(undefined, "")).toHaveLength(1);
    expect(orderProblems({ type: "harvest", unitIds: [], x: 1, y: 1 }, "")).toHaveLength(1);
    expect(orderProblems({ type: "harvest", unitIds: [4], x: 1, y: 1 }, MINING_HINT)).toHaveLength(
      1,
    );
  });
});

const settled: MoveReport = {
  moved: [4, 5, 9],
  hadWorked: [4, 5],
  states: { "4": 0, "5": 0, "9": 0 },
  before: { "4": [3, 3], "5": [4, 4] },
  after: { "4": [3, 3], "5": [4, 4] },
};

describe("move then idle verdicts", () => {
  it("passes when every harvester that worked now stands idle and still", () => {
    expect(moveIdleProblems(settled)).toEqual([]);
  });

  it("fails when a moved harvester works again or keeps moving", () => {
    expect(moveIdleProblems({ ...settled, states: { ...settled.states, "4": 1 } })).toEqual([
      "harvesters 4 resumed work after a move",
    ]);
    expect(moveIdleProblems({ ...settled, after: { "4": [3, 3], "5": [5, 4] } })).toEqual([
      "harvesters 5 kept moving after a move",
    ]);
  });

  it("fails when the order named no harvester that had worked", () => {
    expect(moveIdleProblems({ ...settled, moved: [9] })).toHaveLength(1);
  });
});
