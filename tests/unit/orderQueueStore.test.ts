import { describe, expect, it } from "vitest";
import { OrderQueues } from "../../src/sim/orderQueue";

const leg = { order: 1, x: 1, y: 2, targetId: -1, targetGen: 0 };

describe("OrderQueues", () => {
  it("holds no entry for a unit with no legs left", () => {
    const queues = new OrderQueues();
    queues.append(4, leg);
    queues.restore(4, queues.takeAll(4).slice(1));
    expect(queues.idsAscending()).toEqual([]);
  });

  it("restores legs in their order", () => {
    const queues = new OrderQueues();
    const second = { ...leg, x: 2 };
    queues.restore(1, [leg, second]);
    expect(queues.legsOf(1)).toEqual([leg, second]);
  });
});
