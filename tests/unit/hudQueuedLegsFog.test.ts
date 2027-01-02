import { describe, expect, it } from "vitest";
import type { Sim } from "../../src/sim/tick";
import { Order } from "../../src/sim/orderState";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { SCOUT, withFog } from "./support/fogFixture";
import { legRows, type LegRow } from "./support/legRows";

const NEAR = { x: 3, y: 1 };
const FAR = { x: 7, y: 7 };

interface Queued {
  readonly sim: Sim;
  readonly foe: number;
  readonly mine: number;
}

function queuedAttack(foeAt: { x: number; y: number }): Queued {
  const { sim, add } = withFog(8, 8);
  const mine = add(0, SCOUT, 1, 1);
  const foe = add(1, SCOUT, foeAt.x, foeAt.y);
  const { store, orderQueue } = sim.world;
  orderQueue.append(mine, {
    order: Order.Attack,
    x: 0,
    y: 0,
    targetId: foe,
    targetGen: store.gen[foe],
  });
  return { sim, foe, mine };
}

const wireLegs = (sim: Sim): LegRow[] =>
  legRows(buildSnapshot(sim, sim.step(), 0).message.hud.queuedLegs);

describe("snapshot hud queued legs under fog", () => {
  it("names a visible target", () => {
    const { sim, foe, mine } = queuedAttack(NEAR);
    expect(wireLegs(sim)).toEqual([{ unit: mine, x: 0, y: 0, target: foe }]);
  });

  it("sends nothing for a fogged target and nothing changes when it dies there", () => {
    const { sim, foe } = queuedAttack(FAR);
    const before = wireLegs(sim);
    sim.world.store.free(foe);
    expect(wireLegs(sim)).toEqual(before);
    expect(before).toEqual([]);
  });
});
