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
}

function scene(): Scene {
  const { sim, add } = wyrmFog();
  const mine = add("scout", 0, ORIGIN, ROW);
  const hiddenEnemy = add("scout", 1, ORIGIN + FAR, ROW);
  const seenEnemy = add("scout", 1, ORIGIN + 2, ROW);
  const wyrm = add("wyrm", NEUTRAL, ORIGIN + FAR, ROW + FAR / 2);
  sim.step();
  return { sim, mine, hiddenEnemy, seenEnemy, wyrm };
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
});
