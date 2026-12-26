import { describe, expect, it } from "vitest";
import { ENTITY_CAPACITY } from "../../src/sim/world";
import { MAX_COMMAND_ARRAY_LENGTH } from "../../src/sim/sanitize";
import { boundedProbe } from "./support/boundedArray";
import { makeSim, rejections } from "./sim-fixture";

describe("array copying", () => {
  const FAST_MS = 500;
  const cap = MAX_COMMAND_ARRAY_LENGTH;

  it("pins the cap to the entity capacity contract", () => {
    expect(MAX_COMMAND_ARRAY_LENGTH).toBe(ENTITY_CAPACITY);
    expect(MAX_COMMAND_ARRAY_LENGTH).toBe(4096);
  });

  function timedRejections(unitIds: unknown): { reasons: string[]; ms: number } {
    const { sim } = makeSim();
    const started = performance.now();
    const reasons = rejections(sim, { type: "stop", unitIds }, 0);
    return { reasons, ms: performance.now() - started };
  }

  it("rejects a huge sparse array quickly", () => {
    const probe = boundedProbe([], [2 ** 32 - 1], cap);
    const { reasons, ms } = timedRejections(probe.source);
    expect(probe.budgetExceeded()).toBe(false);
    expect(reasons).toEqual(["malformedCommand"]);
    expect(ms).toBeLessThan(FAST_MS);
  });

  it("does not hang on an own iterator that never ends", () => {
    const { sim, mine } = makeSim();
    const probe = boundedProbe([mine], [1], cap, { endlessIterator: true });
    sim.submit({ type: "stop", unitIds: probe.source as number[] }, 0);
    sim.step();
    expect(probe.budgetExceeded()).toBe(false);
    expect(sim.log[0].command).toEqual({ type: "stop", unitIds: [mine] });
  });

  it("copies indexed contents even when the iterator disagrees", () => {
    const { sim, mine } = makeSim();
    const probe = boundedProbe([mine, mine], [2], cap, { iteratorItems: [999] });
    sim.submit({ type: "stop", unitIds: probe.source as number[] }, 0);
    expect(sim.step()).toEqual([]);
    expect(probe.budgetExceeded()).toBe(false);
    expect(sim.log[0].command).toEqual({ type: "stop", unitIds: [mine, mine] });
  });

  it("accepts an array exactly at the cap and rejects one past it", () => {
    const { sim, mine } = makeSim();
    sim.submit({ type: "stop", unitIds: Array.from({ length: cap }, () => mine) }, 0);
    expect(sim.step()).toEqual([]);
    expect(sim.log).toHaveLength(1);
    const pastCap = Array.from({ length: cap + 1 }, () => mine);
    expect(rejections(makeSim().sim, { type: "stop", unitIds: pastCap }, 0)).toEqual([
      "malformedCommand",
    ]);
  });

  it("keeps holes as undefined and rejects them", () => {
    const { sim, mine } = makeSim();
    const holey = new Array<unknown>(3);
    holey[0] = mine;
    holey[2] = mine;
    expect(rejections(sim, { type: "stop", unitIds: holey }, 0)).toEqual(["unknownUnit"]);
  });
});
