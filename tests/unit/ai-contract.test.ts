import { describe, expect, it } from "vitest";
import { built, config, snapshot, unit, plan } from "./support/aiFixtures";

describe("contract and determinism", () => {
  it("emits only plain serialisable contract commands", () => {
    const snap = snapshot({
      structures: built("power", "refinery", "barracks", "factory"),
      units: [unit(41, "infantry")],
    });
    const commands = plan(snap, config, 600);
    expect(JSON.parse(JSON.stringify(commands))).toEqual(commands);
  });

  it("does not mutate its inputs", () => {
    const snap = snapshot({ structures: built("power") });
    const before = JSON.stringify([snap, config]);
    plan(snap, config, 600);
    expect(JSON.stringify([snap, config])).toBe(before);
  });

  it("returns the same commands for the same inputs", () => {
    const snap = snapshot({
      structures: built("power", "refinery"),
      units: [unit(41, "infantry")],
    });
    expect(plan(snap, config, 600)).toEqual(plan(snap, config, 600));
  });

  it("never targets anything outside the snapshot", () => {
    const snap = snapshot({
      structures: built("power", "refinery", "barracks", "factory"),
      units: [unit(41, "infantry")],
      visibleEnemyStructures: [],
    });
    const attacks = plan(snap, config, 1200).filter((c) => c.type === "attackMove");
    expect(attacks).toEqual([{ type: "attackMove", unitIds: [41], ...config.attackTarget }]);
  });
});
