import { describe, expect, it } from "vitest";
import { createWorld } from "../../src/sim/world";

function sortedNames(names: readonly string[]): string[] {
  const copy = [...names];
  copy.sort((a, b) => a.localeCompare(b));
  return copy;
}

const hashedWorldFields = [
  "battle",
  "disturbance",
  "grid",
  "orderQueue",
  "paths",
  "players",
  "production",
  "rngState",
  "store",
  "submerged",
  "tick",
  "vibration",
];
const excludedWorldFields = ["events", "unitSpeedPerMille"];

describe("hashWorld fields", () => {
  it("accounts for every world field as hashed or explicitly excluded", () => {
    const world = createWorld({ width: 4, height: 3, seed: 9, players: [] });
    const accountedFor = [...hashedWorldFields, ...excludedWorldFields];
    expect(sortedNames(Object.keys(world))).toEqual(sortedNames(accountedFor));
  });
});
