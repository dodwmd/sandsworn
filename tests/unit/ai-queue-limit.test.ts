import { describe, expect, it } from "vitest";
import { planBuildOrder } from "../../src/ai/buildOrder";
import { planUnitQueue } from "../../src/ai/production";
import type { AiCommand, OwnedStructure, PendingItem } from "../../src/ai/types";
import { built, config, pending, snapshot, unit } from "./support/aiFixtures";
import { harvester, run, waveForce } from "./support/restraintFixtures";

const BARRACKS = 21;
const SECOND_BARRACKS = 31;
const twoBarracks: OwnedStructure[] = [
  ...built("power", "barracks"),
  { id: SECOND_BARRACKS, defId: "barracks", x: 70, y: 20 },
];

function infantryIn(producerId: number, count: number): PendingItem[] {
  return Array.from({ length: count }, () => ({ defId: "infantry", remaining: 0, producerId }));
}

function structuresQueued(commands: AiCommand[]): number {
  return commands.filter((c) => c.type === "queueStructure").length;
}

describe("structure queue room", () => {
  it("does not queue a build order entry when the structure queue is full", () => {
    const full = snapshot({
      structures: built("power"),
      pendingStructures: [pending("refinery"), pending("emplacement")],
      queueLimit: 2,
    });
    expect(planBuildOrder(full, config)).toEqual([]);
  });

  it("queues the next build order entry while the structure queue has room", () => {
    const roomy = snapshot({
      structures: built("power"),
      pendingStructures: [pending("refinery")],
      queueLimit: 2,
    });
    expect(structuresQueued(planBuildOrder(roomy, config))).toBe(1);
  });

  it("does not queue a defence structure into a full structure queue", () => {
    const rich = {
      supplies: 2000,
      units: [harvester, ...waveForce, unit(44, "infantry")],
      pendingStructures: [pending("factory")],
    };
    expect(structuresQueued(run(1000, { ...rich, queueLimit: 1 }).commands)).toBe(0);
    expect(structuresQueued(run(1000, { ...rich, queueLimit: 2 }).commands)).toBe(1);
  });
});

describe("unit queue room", () => {
  function producerFor(pendingUnits: PendingItem[], queueLimit: number): number | undefined {
    const snap = snapshot({ structures: twoBarracks, pendingUnits, queueLimit });
    const command = planUnitQueue(snap, config, "infantry").at(0);
    return command?.type === "queueUnit" ? command.producerId : undefined;
  }

  it("does not queue a unit when every producer queue is full", () => {
    const queues = [...infantryIn(BARRACKS, 2), ...infantryIn(SECOND_BARRACKS, 2)];
    expect(producerFor(queues, 2)).toBeUndefined();
  });

  it("uses the producer that still has room", () => {
    expect(producerFor(infantryIn(BARRACKS, 2), 2)).toBe(SECOND_BARRACKS);
  });
});
