import { describe, expect, it } from "vitest";
import { eventsForPlayer, type EventLens, type PlayerEvent } from "../../src/sim/eventRelevance";
import type { SimEvent } from "../../src/sim/world";

const ME = 1;
const THEM = 0;
const SEEN = { x: 4, y: 7 };
const HIDDEN = { x: 30, y: 12 };

function lens(visibleIds: readonly number[] = []): EventLens {
  return {
    player: ME,
    tileVisible: (x, y) => x === SEEN.x && y === SEEN.y,
    entityVisible: (id) => visibleIds.includes(id),
  };
}

function relevant(event: SimEvent, view: EventLens = lens()): PlayerEvent[] {
  return eventsForPlayer([event], view);
}

describe.each(["unitDied", "unitDevoured", "courierLeft"] as const)("%s", (type) => {
  it("reaches the owner wherever it happened", () => {
    const event = { type, id: 1, owner: ME, ...HIDDEN };
    expect(relevant(event)).toEqual([event]);
  });

  it("reaches a player who sees the tile", () => {
    const event = { type, id: 1, owner: THEM, ...SEEN };
    expect(relevant(event)).toEqual([event]);
  });

  it("is withheld from a player who owns nothing there and sees nothing", () => {
    expect(relevant({ type, id: 1, owner: THEM, ...HIDDEN })).toEqual([]);
  });
});

describe("structureDestroyed", () => {
  const base = { type: "structureDestroyed", id: 1, w: 3, h: 2 } as const;

  it("reaches the owner wherever it happened", () => {
    const event = { ...base, owner: ME, ...HIDDEN };
    expect(relevant(event)).toEqual([event]);
  });

  it("reaches a player who sees any tile of the footprint, not only the anchor", () => {
    const event = { ...base, owner: THEM, x: SEEN.x - 2, y: SEEN.y - 1 };
    expect(relevant(event)).toEqual([event]);
  });

  it("is withheld when no footprint tile is visible", () => {
    expect(relevant({ ...base, owner: THEM, x: SEEN.x + 1, y: SEEN.y })).toEqual([]);
  });
});

describe("structureSold", () => {
  const base = { type: "structureSold", id: 1, w: 3, h: 2, refund: 75 } as const;

  it("reaches the owner wherever it happened", () => {
    const event = { ...base, owner: ME, ...HIDDEN };
    expect(relevant(event)).toEqual([event]);
  });

  it("reaches a player who sees any tile of the footprint", () => {
    const event = { ...base, owner: THEM, x: SEEN.x - 2, y: SEEN.y - 1 };
    expect(relevant(event)).toEqual([event]);
  });

  it("is withheld when no footprint tile is visible", () => {
    expect(relevant({ ...base, owner: THEM, x: SEEN.x + 1, y: SEEN.y })).toEqual([]);
  });
});

describe("structureReady", () => {
  it("reaches only the player whose queue finished it, whatever the item id", () => {
    const mine: SimEvent = { type: "structureReady", itemId: 0, player: ME };
    const theirs: SimEvent = { type: "structureReady", itemId: 1, player: THEM };
    expect(eventsForPlayer([mine, theirs], lens([0, 1]))).toEqual([mine]);
  });
});

describe("wyrmWarning", () => {
  const warning = { type: "wyrmWarning", assetId: 3, owner: ME } as const;

  it("keeps the wyrm tile while that tile is visible", () => {
    const event = { ...warning, ...SEEN };
    expect(relevant(event)).toEqual([event]);
  });

  it("names the threatened asset and drops the wyrm tile while it is hidden", () => {
    expect(relevant({ ...warning, ...HIDDEN })).toEqual([warning]);
  });

  it("is withheld from a player whose assets are not threatened", () => {
    expect(relevant({ ...warning, owner: THEM, ...SEEN })).toEqual([]);
  });
});

const ENTITY_EVENTS = ["unitLifted", "unitDropped", "buildComplete", "harvesterDelivered"] as const;

describe.each(ENTITY_EVENTS)("%s", (type) => {
  const event = {
    unitLifted: { type, id: 5, lifterId: 6 },
    unitDropped: { type, id: 5, x: 1, y: 1 },
    buildComplete: { type, id: 5 },
    harvesterDelivered: { type, id: 5, x: 1, y: 1 },
  }[type] as SimEvent;

  it("reaches a player who sees the entity", () => {
    expect(relevant(event, lens([5]))).toEqual([event]);
  });

  it("is withheld when the entity is not visible", () => {
    expect(relevant(event, lens([6]))).toEqual([]);
  });
});

describe("commandRejected", () => {
  it("reaches only the rejected player", () => {
    const mine: SimEvent = { type: "commandRejected", reason: "wrongOwner", player: ME };
    const theirs: SimEvent = { type: "commandRejected", reason: "wrongOwner", player: THEM };
    expect(eventsForPlayer([mine, theirs], lens())).toEqual([mine]);
  });
});

describe.each(["victory", "defeat"] as const)("%s", (type) => {
  it("reaches every player", () => {
    const event = { type, player: THEM };
    expect(relevant(event)).toEqual([event]);
  });
});

describe("queueSkipped", () => {
  it("reaches only the player whose order it was", () => {
    const own = { type: "queueSkipped", player: ME } as const;
    expect(relevant(own)).toEqual([own]);
    expect(relevant({ type: "queueSkipped", player: THEM })).toEqual([]);
  });
});

describe("slabPlaced", () => {
  it("reaches the owner wherever it was laid", () => {
    const event = { type: "slabPlaced", player: ME, ...HIDDEN } as const;
    expect(relevant(event)).toEqual([event]);
  });

  it("reaches a player who sees the tile", () => {
    const event = { type: "slabPlaced", player: THEM, ...SEEN } as const;
    expect(relevant(event)).toEqual([event]);
  });

  it("is withheld from a player who cannot see the tile", () => {
    expect(relevant({ type: "slabPlaced", player: THEM, ...HIDDEN })).toEqual([]);
  });
});

describe("unitStormed", () => {
  it("reaches the owner wherever the unit is", () => {
    const event = { type: "unitStormed", id: 1, owner: ME } as const;
    expect(relevant(event)).toEqual([event]);
  });

  it("never reaches another player, even one who sees the unit", () => {
    expect(relevant({ type: "unitStormed", id: 1, owner: THEM }, lens([1]))).toEqual([]);
  });
});

describe("eventsForPlayer", () => {
  it("keeps event order and is repeatable", () => {
    const events: SimEvent[] = [
      { type: "unitDied", id: 2, owner: ME, ...HIDDEN },
      { type: "unitDied", id: 1, owner: THEM, ...HIDDEN },
      { type: "unitDied", id: 3, owner: ME, ...SEEN },
    ];
    const first = eventsForPlayer(events, lens());
    expect(first.map((event) => "id" in event && event.id)).toEqual([2, 3]);
    expect(eventsForPlayer(events, lens())).toEqual(first);
  });
});

describe("assetAttacked", () => {
  const base = { type: "assetAttacked", id: 3, structure: true } as const;

  it("reaches the owner wherever it happened", () => {
    const event = { ...base, owner: ME, ...HIDDEN };
    expect(relevant(event)).toEqual([event]);
  });

  it("reaches a player who sees the tile", () => {
    const event = { ...base, owner: THEM, ...SEEN };
    expect(relevant(event)).toEqual([event]);
  });

  it("is withheld from a player who owns nothing there and sees nothing", () => {
    expect(relevant({ ...base, owner: THEM, ...HIDDEN })).toEqual([]);
  });
});
