import { describe, expect, it } from "vitest";
import { planUnitQueue } from "../../src/ai/production";
import type { OwnedStructure, PendingItem } from "../../src/ai/types";
import { built, config, snapshot } from "./support/aiFixtures";

const twoBarracks: OwnedStructure[] = [
  ...built("power", "barracks"),
  { id: 31, defId: "barracks", x: 70, y: 20 },
];
const FIRST = 21;
const SECOND = 31;

function building(producerId: number, ...defIds: string[]): PendingItem[] {
  return defIds.map((defId) => ({ defId, remaining: 0, producerId }));
}

function producerFor(pendingUnits: PendingItem[]): number | undefined {
  const command = planUnitQueue(
    snapshot({ structures: twoBarracks, pendingUnits }),
    config,
    "infantry",
  ).at(0);
  return command?.type === "queueUnit" ? command.producerId : undefined;
}

describe("unit production with several producers", () => {
  it("uses the first producer while every queue is empty", () => {
    expect(producerFor([])).toBe(FIRST);
  });

  it("moves to the producer with the shorter queue", () => {
    expect(producerFor(building(FIRST, "infantry", "infantry"))).toBe(SECOND);
  });

  it("returns to the first producer when the queues are level", () => {
    const queues = [...building(FIRST, "infantry"), ...building(SECOND, "infantry")];
    expect(producerFor(queues)).toBe(FIRST);
  });
});
