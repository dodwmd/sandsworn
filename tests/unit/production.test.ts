import { describe, expect, it } from "vitest";
import {
  addStructure,
  expectAccepted,
  itemsOf,
  makeProduction,
  queueStructure,
  queueUnit,
  RULES,
  send,
  stepAll,
  supplies,
  withWorks,
  withYard,
} from "./support/productionFixture";

describe("queueStructure", () => {
  it("enqueues an allowed structure and charges nothing before it builds", () => {
    const sim = withYard();
    expectAccepted(queueStructure(sim, "plant"));
    expect(itemsOf(sim)).toHaveLength(1);
  });

  it.each([
    ["an unknown definition", "nothing-here", "unknownDefinition"],
    ["a unit id", "grunt", "unknownDefinition"],
    ["a structure of another house", "blue-only", "notAllowed"],
    ["a structure whose requirements are unmet", "works", "requirementsUnmet"],
  ])("rejects %s", (_name, id, reason) => {
    const sim = withYard();
    expect(queueStructure(sim, id)).toEqual([reason]);
    expect(itemsOf(sim)).toHaveLength(0);
  });

  it("accepts a faction-only structure for its own house", () => {
    const sim = makeProduction();
    expectAccepted(queueStructure(sim, "blue-only", 1));
  });

  it("rejects a requirement owned only by another player", () => {
    const sim = makeProduction();
    addStructure(sim, "yard", 1, [2, 2]);
    expect(queueStructure(sim, "plant")).toEqual(["requirementsUnmet"]);
  });

  it("rejects a player whose faction is unknown to the data", () => {
    const sim = withYard();
    sim.world.players[0].factionId = "ghost";
    expect(queueStructure(sim, "plant")).toEqual(["notAllowed"]);
  });

  it("rejects when supplies are below the full cost, accepts at exactly the cost", () => {
    const sim = withYard();
    sim.world.players[0].supplies = 99;
    expect(queueStructure(sim, "plant")).toEqual(["notEnoughSupplies"]);
    sim.world.players[0].supplies = 100;
    expectAccepted(queueStructure(sim, "plant"));
  });

  it("rejects beyond the queue limit and accepts exactly up to it", () => {
    const sim = withYard();
    for (let i = 0; i < RULES.queueLimit; i++) expectAccepted(queueStructure(sim, "plant"));
    expect(queueStructure(sim, "plant")).toEqual(["queueFull"]);
  });

  it("keeps each player's queue separate", () => {
    const sim = withYard();
    for (let i = 0; i < RULES.queueLimit; i++) queueStructure(sim, "plant");
    expectAccepted(queueStructure(sim, "blue-only", 1));
  });
});

describe("production command log", () => {
  it("logs accepted production commands and leaves rejected ones out", () => {
    const sim = withYard();
    expect(queueStructure(sim, "nothing-here")).toEqual(["unknownDefinition"]);
    expect(sim.log).toEqual([]);
    expectAccepted(queueStructure(sim, "plant"));
    expect(sim.log.map((entry) => entry.command.type)).toEqual(["queueStructure"]);
  });
});

describe("affordability of queued items", () => {
  it("counts what queued items still owe against the supplies", () => {
    const sim = withYard();
    sim.world.players[0].supplies = 250;
    expectAccepted(queueStructure(sim, "plant"));
    expectAccepted(queueStructure(sim, "plant"));
    expect(queueStructure(sim, "plant")).toEqual(["notEnoughSupplies"]);
    expect(itemsOf(sim)).toHaveLength(2);
  });

  it("accepts when supplies cover every queued item exactly", () => {
    const sim = withYard();
    sim.world.players[0].supplies = 300;
    for (let i = 0; i < 3; i++) expectAccepted(queueStructure(sim, "plant"));
  });

  it("does not count what another player's items owe", () => {
    const sim = withYard();
    addStructure(sim, "yard", 1, [14, 14]);
    queueStructure(sim, "blue-only", 1);
    sim.world.players[0].supplies = 100;
    expectAccepted(queueStructure(sim, "plant"));
  });

  it("frees the commitment when an item is cancelled", () => {
    const sim = withYard();
    sim.world.players[0].supplies = 150;
    queueStructure(sim, "plant");
    expect(queueStructure(sim, "plant")).toEqual(["notEnoughSupplies"]);
    send(sim, { type: "cancelQueue", player: 0, itemId: itemsOf(sim)[0].id });
    expectAccepted(queueStructure(sim, "plant"));
  });

  it("counts unit items of the same player against structure queueing", () => {
    const { sim, works } = withWorks();
    sim.world.players[0].supplies = 150;
    expectAccepted(queueUnit(sim, works, "grunt"));
    expect(queueStructure(sim, "plant")).toEqual(["notEnoughSupplies"]);
  });
});

describe("structure queues of several players", () => {
  it("builds each player's structure queue in parallel", () => {
    const sim = withYard();
    addStructure(sim, "yard", 1, [14, 14]);
    queueStructure(sim, "plant");
    queueStructure(sim, "plant", 1);
    const progress = sim.world.production.items.map((item) => [item.player, item.progress]);
    expect(progress).toEqual([
      [0, 2000],
      [1, 500],
    ]);
  });
});

describe("structure build progress and cost", () => {
  it("builds in buildTime ticks, charging progressively and exactly the cost", () => {
    const sim = withYard();
    queueStructure(sim, "plant");
    expect(supplies(sim)).toBe(990);
    stepAll(sim, 8);
    expect(supplies(sim)).toBe(910);
    expect(itemsOf(sim)[0].ready).toBe(false);
    const events = stepAll(sim, 1);
    expect(itemsOf(sim)[0]).toMatchObject({ ready: true, spent: 100 });
    expect(supplies(sim)).toBe(900);
    expect(events.filter((e) => e.type === "buildComplete")).toHaveLength(1);
    stepAll(sim, 5);
    expect(supplies(sim)).toBe(900);
  });

  it("completes a zero buildTime item immediately for its full cost", () => {
    const sim = makeProduction();
    queueStructure(sim, "yard");
    expect(itemsOf(sim)[0]).toMatchObject({ ready: true, spent: 0 });
  });

  it("builds queued items one at a time in queue order", () => {
    const sim = withYard();
    queueStructure(sim, "plant");
    queueStructure(sim, "plant");
    const [first, second] = itemsOf(sim);
    expect(first.progress).toBeGreaterThan(0);
    expect(second.progress).toBe(0);
    stepAll(sim, 9);
    const after = itemsOf(sim);
    expect(after[0].ready).toBe(true);
    expect(after[1].progress).toBeGreaterThan(0);
    expect(after[1].ready).toBe(false);
  });

  it("pauses without funds and resumes when affordable", () => {
    const sim = withYard();
    queueStructure(sim, "plant");
    sim.world.players[0].supplies = 5;
    stepAll(sim, 3);
    expect(itemsOf(sim)[0]).toMatchObject({ progress: 1000, spent: 10 });
    expect(supplies(sim)).toBe(5);
    sim.world.players[0].supplies = 500;
    stepAll(sim, 20);
    expect(itemsOf(sim)[0]).toMatchObject({ ready: true, spent: 100 });
  });

  it("pays exactly the step when supplies equal it", () => {
    const sim = withYard();
    queueStructure(sim, "plant");
    sim.world.players[0].supplies = 10;
    stepAll(sim, 1);
    expect(supplies(sim)).toBe(0);
    expect(itemsOf(sim)[0].spent).toBe(20);
  });

  it("scales speed by the faction buildSpeed modifier", () => {
    const sim = makeProduction();
    addStructure(sim, "yard", 1, [2, 2]);
    queueStructure(sim, "plant", 1);
    stepAll(sim, 18);
    expect(itemsOf(sim)[0].ready).toBe(false);
    stepAll(sim, 1);
    expect(itemsOf(sim)[0].ready).toBe(true);
  });
});

describe("power and low power", () => {
  it("sums produced and used power per player from finished structures only", () => {
    const sim = withYard();
    addStructure(sim, "plant", 0, [6, 2]);
    addStructure(sim, "works", 0, [10, 2]);
    addStructure(sim, "plant", 1, [14, 2]);
    queueStructure(sim, "plant");
    stepAll(sim, 1);
    const [mine, theirs] = sim.world.players;
    expect([mine.powerProduced, mine.powerUsed]).toEqual([50, 30]);
    expect([theirs.powerProduced, theirs.powerUsed]).toEqual([50, 0]);
  });

  it("slows progress by the data-driven factor when used exceeds produced", () => {
    const sim = withYard();
    addStructure(sim, "works", 0, [10, 2]);
    queueStructure(sim, "plant");
    stepAll(sim, 18);
    expect(itemsOf(sim)[0].ready).toBe(false);
    stepAll(sim, 1);
    expect(itemsOf(sim)[0].ready).toBe(true);
  });

  it("does not slow when used equals produced", () => {
    const sim = withYard();
    addStructure(sim, "plant", 0, [6, 2]);
    addStructure(sim, "tap", 0, [10, 2]);
    queueStructure(sim, "plant");
    stepAll(sim, 9);
    expect(itemsOf(sim)[0].ready).toBe(true);
  });

  it("uses a different slowdown factor when the rules change", () => {
    const sim = makeProduction({ ...RULES, lowPowerBuildSpeed: 250 });
    addStructure(sim, "yard", 0, [2, 2]);
    addStructure(sim, "works", 0, [10, 2]);
    queueStructure(sim, "plant");
    stepAll(sim, 38);
    expect(itemsOf(sim)[0].ready).toBe(false);
    stepAll(sim, 1);
    expect(itemsOf(sim)[0].ready).toBe(true);
  });

  it("recovers full speed when power returns", () => {
    const sim = withYard();
    addStructure(sim, "works", 0, [10, 2]);
    queueStructure(sim, "plant");
    stepAll(sim, 4);
    addStructure(sim, "plant", 0, [6, 2]);
    stepAll(sim, 7);
    expect(itemsOf(sim)[0].ready).toBe(false);
    stepAll(sim, 1);
    expect(itemsOf(sim)[0].ready).toBe(true);
  });

  it("still progresses under low power when the slowed rate rounds below one", () => {
    const sim = makeProduction({ ...RULES, lowPowerBuildSpeed: 1 });
    addStructure(sim, "yard", 1, [2, 2]);
    addStructure(sim, "tap", 1, [10, 2]);
    queueStructure(sim, "plant", 1);
    stepAll(sim, 5);
    expect(itemsOf(sim)[0].progress).toBeGreaterThanOrEqual(5);
  });
});
