import { describe, expect, it } from "vitest";
import type { Sim } from "../../src/sim/tick";
import { siteOf, type SimEvent } from "../../src/sim/world";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { NEUTRAL, wyrmFog } from "./support/wyrmFogFixture";

const ORIGIN = 10;
const ROW = 20;
const FAR = 20;

interface Scene {
  readonly sim: Sim;
  readonly mine: number;
  readonly hiddenEnemy: number;
  readonly seenEnemy: number;
  readonly wyrm: number;
  readonly lonely: number;
}

function scene(): Scene {
  const { sim, add } = wyrmFog();
  add("scout", 1, ORIGIN + FAR, ROW + FAR);
  add("scout", 1, ORIGIN + FAR + 1, ROW + FAR);
  const mine = add("scout", 0, ORIGIN, ROW);
  const hiddenEnemy = add("scout", 1, ORIGIN + FAR, ROW);
  const seenEnemy = add("scout", 1, ORIGIN + 2, ROW);
  const wyrm = add("wyrm", NEUTRAL, ORIGIN + FAR, ROW + FAR / 2);
  const lonely = add("scout", 0, 60, 60);
  sim.step();
  return { sim, mine, hiddenEnemy, seenEnemy, wyrm, lonely };
}

function devoured(scenario: Scene, id: number): SimEvent {
  return { type: "unitDevoured", id, ...siteOf(scenario.sim.world, id) };
}

function warningOf(scenario: Scene, wyrmLike: number): SimEvent {
  const { x, y } = siteOf(scenario.sim.world, wyrmLike);
  return { type: "wyrmWarning", assetId: scenario.mine, owner: 0, x, y };
}

function delivered(scenario: Scene, events: SimEvent[], player: number): readonly unknown[] {
  return buildSnapshot(scenario.sim, events, player).message.events;
}

describe("snapshot events", () => {
  it("drops a hidden enemy's death and keeps a seen one and your own", () => {
    const s = scene();
    const events = [s.mine, s.hiddenEnemy, s.seenEnemy].map((id) => devoured(s, id));
    expect(delivered(s, events, 0)).toEqual([devoured(s, s.mine), devoured(s, s.seenEnemy)]);
  });

  it("shows the enemy its own death wherever it happened", () => {
    const s = scene();
    const own = devoured(s, s.hiddenEnemy);
    expect(delivered(s, [own], 1)).toEqual([own]);
  });

  it("sends a wyrm warning without the wyrm tile while the wyrm is hidden", () => {
    const s = scene();
    expect(delivered(s, [warningOf(s, s.wyrm)], 0)).toEqual([
      { type: "wyrmWarning", assetId: s.mine, owner: 0 },
    ]);
  });

  it("keeps the wyrm tile once a friendly unit sees it", () => {
    const s = scene();
    const warning = warningOf(s, s.seenEnemy);
    expect(delivered(s, [warning], 0)).toEqual([warning]);
  });

  it("judges tiles from the viewing seat: each seat sees a tile the other cannot", () => {
    const s = scene();
    const nearMine = { type: "unitDied", id: 90, owner: NEUTRAL, x: ORIGIN - 3, y: ROW } as const;
    const nearEnemy = {
      type: "unitDied",
      id: 91,
      owner: NEUTRAL,
      x: ORIGIN + FAR,
      y: ROW,
    } as const;
    const events = [nearMine, nearEnemy];
    expect(delivered(s, events, 0)).toEqual([nearMine]);
    expect(delivered(s, events, 1)).toEqual([nearEnemy]);
  });

  it("warns the viewing seat about its own asset, with the tile only where that seat sees it", () => {
    const s = scene();
    const { x, y } = siteOf(s.sim.world, s.hiddenEnemy);
    const seenByEnemy: SimEvent = { type: "wyrmWarning", assetId: s.hiddenEnemy, owner: 1, x, y };
    const { x: wx, y: wy } = siteOf(s.sim.world, s.wyrm);
    const hiddenFromEnemy: SimEvent = { ...seenByEnemy, x: wx, y: wy };
    expect(delivered(s, [seenByEnemy], 1)).toEqual([seenByEnemy]);
    expect(delivered(s, [hiddenFromEnemy], 1)).toEqual([
      { type: "wyrmWarning", assetId: s.hiddenEnemy, owner: 1 },
    ]);
    expect(delivered(s, [seenByEnemy, hiddenFromEnemy], 0)).toEqual([]);
  });

  it("delivers a structure's death to its owning seat wherever it stood, whichever seat that is", () => {
    const s = scene();
    const lost = { type: "structureDestroyed", id: 92, w: 2, h: 2, x: 50, y: 50 } as const;
    expect(delivered(s, [{ ...lost, owner: 0 }], 0)).toEqual([{ ...lost, owner: 0 }]);
    expect(delivered(s, [{ ...lost, owner: 1 }], 1)).toEqual([{ ...lost, owner: 1 }]);
    expect(delivered(s, [{ ...lost, owner: 1 }], 0)).toEqual([]);
    expect(delivered(s, [{ ...lost, owner: 0 }], 1)).toEqual([]);
  });

  it.each([
    ["buildComplete", (id: number): SimEvent => ({ type: "buildComplete", id })],
    ["unitLifted", (id: number): SimEvent => ({ type: "unitLifted", id, lifterId: 99 })],
    ["unitDropped", (id: number): SimEvent => ({ type: "unitDropped", id, x: 1, y: 1 })],
    [
      "harvesterDelivered",
      (id: number): SimEvent => ({ type: "harvesterDelivered", id, x: 1, y: 1 }),
    ],
  ])("%s reaches only the seats that see the entity it names", (_name, make) => {
    const s = scene();
    expect([s.mine, s.hiddenEnemy, s.seenEnemy].every((id) => id >= 2)).toBe(true);
    const events = [s.mine, s.hiddenEnemy, s.seenEnemy, s.lonely].map(make);
    expect(delivered(s, events, 0)).toEqual([s.mine, s.seenEnemy, s.lonely].map(make));
    expect(delivered(s, events, 1)).toEqual([s.mine, s.hiddenEnemy, s.seenEnemy].map(make));
  });
});
