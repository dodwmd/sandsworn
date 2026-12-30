import { describe, expect, it } from "vitest";
import { eventsForPlayer, type EventLens } from "../../src/sim/eventRelevance";
import type { SimEvent } from "../../src/sim/world";

const ME = 1;
const THEM = 0;
const SEEN = { x: 4, y: 7 };

const lens: EventLens = {
  player: ME,
  tileVisible: (x, y) => x === SEEN.x && y === SEEN.y,
  entityVisible: () => false,
};

function shot(
  owner: number,
  from: { x: number; y: number },
  to: { x: number; y: number },
): SimEvent {
  return { type: "unitFired", id: 1, owner, x: from.x, y: from.y, targetX: to.x, targetY: to.y };
}

describe("unitFired", () => {
  const hidden = { x: 30.5, y: 12.5 };

  it("always reaches the shooter's owner", () => {
    const event = shot(ME, hidden, hidden);
    expect(eventsForPlayer([event], lens)).toEqual([event]);
  });

  it("reaches a player who sees the shooter's tile from a fractional position", () => {
    const event = shot(THEM, { x: SEEN.x + 0.5, y: SEEN.y + 0.5 }, hidden);
    expect(eventsForPlayer([event], lens)).toEqual([event]);
  });

  it("reaches a player who sees only the target's tile", () => {
    const event = shot(THEM, hidden, { x: SEEN.x + 0.9, y: SEEN.y + 0.1 });
    expect(eventsForPlayer([event], lens)).toEqual([event]);
  });

  it("is withheld when neither end is visible and the shooter is another player's", () => {
    const event = shot(THEM, hidden, { x: SEEN.x + 1.5, y: SEEN.y + 0.5 });
    expect(eventsForPlayer([event], lens)).toEqual([]);
  });
});
