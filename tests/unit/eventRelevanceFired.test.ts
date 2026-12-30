import { describe, expect, it } from "vitest";
import { eventsForPlayer, type EventLens } from "../../src/sim/eventRelevance";
import type { SimEvent } from "../../src/sim/world";

const ME = 1;
const THEM = 0;
const SEEN = { x: 4, y: 7 };
const HIDDEN = { x: 30.5, y: 12.5 };
const SEEN_SPOT = { x: SEEN.x + 0.5, y: SEEN.y + 0.25 };
const OTHER_SEEN_SPOT = { x: SEEN.x + 0.75, y: SEEN.y + 0.5 };

const lens: EventLens = {
  player: ME,
  tileVisible: (x, y) => x === SEEN.x && y === SEEN.y,
  entityVisible: () => false,
};

interface Spot {
  x: number;
  y: number;
}

function shot(owner: number, from: Spot, to: Spot): SimEvent {
  return { type: "unitFired", id: 41, owner, x: from.x, y: from.y, targetX: to.x, targetY: to.y };
}

function sent(event: SimEvent): unknown[] {
  return eventsForPlayer([event], lens);
}

describe("unitFired for the shooter's own seat", () => {
  it("is sent whole when the target tile is visible", () => {
    const event = shot(ME, HIDDEN, SEEN_SPOT);
    expect(sent(event)).toEqual([event]);
  });

  it("is sent as the muzzle only when the target tile is hidden", () => {
    expect(sent(shot(ME, SEEN_SPOT, HIDDEN))).toEqual([
      { type: "unitFired", id: 41, owner: ME, x: SEEN_SPOT.x, y: SEEN_SPOT.y },
    ]);
  });
});

describe("unitFired from another seat", () => {
  it("is sent whole when both tiles are visible", () => {
    const event = shot(THEM, SEEN_SPOT, OTHER_SEEN_SPOT);
    expect(sent(event)).toEqual([event]);
  });

  it("is sent as the muzzle only when only the shooter tile is visible", () => {
    expect(sent(shot(THEM, SEEN_SPOT, HIDDEN))).toEqual([
      { type: "unitFired", id: 41, owner: THEM, x: SEEN_SPOT.x, y: SEEN_SPOT.y },
    ]);
  });

  it("is sent as the impact only, with no shooter id or position, when only the target tile is visible", () => {
    expect(sent(shot(THEM, HIDDEN, OTHER_SEEN_SPOT))).toEqual([
      { type: "unitFired", owner: THEM, targetX: OTHER_SEEN_SPOT.x, targetY: OTHER_SEEN_SPOT.y },
    ]);
  });

  it("is withheld when neither tile is visible", () => {
    expect(sent(shot(THEM, HIDDEN, { x: SEEN.x + 1.5, y: SEEN.y + 0.5 }))).toEqual([]);
  });
});
