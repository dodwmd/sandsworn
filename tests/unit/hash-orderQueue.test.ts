import { describe, expect, it } from "vitest";
import { hashWorld } from "../../src/sim/hash";
import type { OrderLeg } from "../../src/sim/orderQueue";
import { createWorld, type World } from "../../src/sim/world";

const leg: OrderLeg = { order: 1, x: 4, y: 5, targetId: -1, targetGen: 0 };
const otherLeg: OrderLeg = { ...leg, order: 3, x: 9 };

function worldWith(legsByUnit: readonly (readonly [number, OrderLeg])[]): World {
  const world = createWorld({ width: 4, height: 3, seed: 9, players: [] });
  for (const [id, queued] of legsByUnit) world.orderQueue.append(id, queued);
  return world;
}

const hashOf = (legsByUnit: readonly (readonly [number, OrderLeg])[]): string =>
  hashWorld(worldWith(legsByUnit));

describe("hashWorld order queues", () => {
  it("changes when a leg is added", () => {
    expect(hashOf([[2, leg]])).not.toBe(hashOf([]));
    expect(
      hashOf([
        [2, leg],
        [2, leg],
      ]),
    ).not.toBe(hashOf([[2, leg]]));
  });

  it.each(Object.keys(leg) as (keyof OrderLeg)[])("changes when leg field %s changes", (field) => {
    expect(hashOf([[2, { ...leg, [field]: leg[field] + 1 }]])).not.toBe(hashOf([[2, leg]]));
  });

  it("changes with which unit holds the leg", () => {
    expect(hashOf([[3, leg]])).not.toBe(hashOf([[2, leg]]));
  });

  it("changes with the order of the legs", () => {
    expect(
      hashOf([
        [2, leg],
        [2, otherLeg],
      ]),
    ).not.toBe(
      hashOf([
        [2, otherLeg],
        [2, leg],
      ]),
    );
  });

  it("does not depend on the order units were queued in", () => {
    expect(
      hashOf([
        [1, otherLeg],
        [2, leg],
      ]),
    ).toBe(
      hashOf([
        [2, leg],
        [1, otherLeg],
      ]),
    );
  });
});
