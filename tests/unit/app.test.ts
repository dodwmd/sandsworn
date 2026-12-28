import { describe, expect, it } from "vitest";
import { createApp, type App, type AppEvent } from "../../src/game/app";
import { harness, LEVELS, type Harness } from "./support/appHarness";

function drive(h: Harness, ...events: AppEvent[]): App {
  const app = createApp(h.deps);
  for (const event of events) app.dispatch(event);
  return app;
}

const toBriefing: AppEvent[] = [{ type: "start" }, { type: "selectHouse", houseId: "house-q" }];
const toBattle: AppEvent[] = [...toBriefing, { type: "begin" }];
const toWon: AppEvent[] = [...toBattle, { type: "victory" }];
const toLost: AppEvent[] = [...toBattle, { type: "defeat" }];

describe("app transitions", () => {
  it("starts on title and presents it", () => {
    const h = harness();
    const app = createApp(h.deps);
    expect(app.state()).toEqual({ screen: "title" });
    expect(h.shown).toEqual([{ screen: "title" }]);
  });

  it("title -> houseSelect on start", () => {
    expect(drive(harness(), { type: "start" }).state()).toEqual({ screen: "houseSelect" });
  });

  it("houseSelect -> briefing for the first level with chosen house", () => {
    expect(drive(harness(), ...toBriefing).state()).toEqual({
      screen: "briefing",
      levelId: "dunes-7",
      houseId: "house-q",
    });
  });

  it("briefing -> battle starts the battle once", () => {
    const h = harness();
    const app = drive(h, ...toBattle);
    expect(app.state()).toEqual({ screen: "battle", levelId: "dunes-7", houseId: "house-q" });
    expect(h.battles).toEqual([{ levelId: "dunes-7", houseId: "house-q" }]);
  });

  it("victory -> won debrief and records progress", () => {
    const h = harness();
    const app = drive(h, ...toWon);
    expect(app.state()).toEqual({
      screen: "debrief",
      outcome: "victory",
      levelId: "dunes-7",
      houseId: "house-q",
    });
    expect(h.saved).toEqual([
      {
        version: 1,
        completedLevels: { "old-1": ["house-z"], "dunes-7": ["house-q"] },
        lastFaction: "house-q",
      },
    ]);
  });

  it("defeat -> lost debrief without writing progress", () => {
    const h = harness();
    const app = drive(h, ...toLost);
    expect(app.state()).toEqual({
      screen: "debrief",
      outcome: "defeat",
      levelId: "dunes-7",
      houseId: "house-q",
    });
    expect(h.saved).toEqual([]);
  });

  it("continue from won debrief advances to next level briefing with same house", () => {
    const app = drive(harness(), ...toWon, { type: "continue" });
    expect(app.state()).toEqual({ screen: "briefing", levelId: "ridge-3", houseId: "house-q" });
  });

  it("continue from won debrief on last level returns to title", () => {
    const app = drive(harness(["only-5"]), ...toWon, { type: "continue" });
    expect(app.state()).toEqual({ screen: "title" });
  });

  it("plays three levels through to title saving progress for each", () => {
    const h = harness();
    const app = drive(
      h,
      ...toWon,
      { type: "continue" },
      { type: "begin" },
      { type: "victory" },
      { type: "continue" },
      { type: "begin" },
      { type: "victory" },
    );
    expect(app.state()).toMatchObject({ screen: "debrief", levelId: "pit-9" });
    app.dispatch({ type: "continue" });
    expect(app.state()).toEqual({ screen: "title" });
    expect(h.battles.map((b) => b.levelId)).toEqual(LEVELS);
    expect(h.saved.map((p) => Object.keys(p.completedLevels))).toEqual([
      ["old-1", "dunes-7"],
      ["old-1", "dunes-7", "ridge-3"],
      ["old-1", "dunes-7", "ridge-3", "pit-9"],
    ]);
  });

  it("retry restarts the same level and house without house select", () => {
    const h = harness();
    const app = drive(h, ...toWon, { type: "continue" }, { type: "begin" }, { type: "defeat" });
    h.battles.length = 0;
    h.shown.length = 0;
    app.dispatch({ type: "retry" });
    expect(app.state()).toEqual({ screen: "battle", levelId: "ridge-3", houseId: "house-q" });
    expect(h.battles).toEqual([{ levelId: "ridge-3", houseId: "house-q" }]);
    expect(h.shown).toEqual([{ screen: "battle", levelId: "ridge-3", houseId: "house-q" }]);
  });

  it("retry can be repeated and keeps the same level and house", () => {
    const h = harness();
    const app = drive(h, ...toLost, { type: "retry" }, { type: "defeat" }, { type: "retry" });
    expect(app.state()).toEqual({ screen: "battle", levelId: "dunes-7", houseId: "house-q" });
    expect(h.battles).toHaveLength(3);
    expect(h.saved).toEqual([]);
  });

  it("play again from won debrief restarts the same level and house", () => {
    const h = harness();
    const app = drive(h, ...toWon);
    const startsBefore = h.battles.length;
    app.dispatch({ type: "retry" });
    expect(app.state()).toEqual({ screen: "battle", levelId: "dunes-7", houseId: "house-q" });
    expect(h.battles).toHaveLength(startsBefore + 1);
    expect(h.battles.at(-1)).toEqual(h.battles.at(-2));
  });

  it("quit from lost debrief returns to title", () => {
    expect(drive(harness(), ...toLost, { type: "quit" }).state()).toEqual({ screen: "title" });
  });

  it("presents each new state in order", () => {
    const h = harness();
    drive(h, ...toWon);
    expect(h.shown.map((s) => s.screen)).toEqual([
      "title",
      "houseSelect",
      "briefing",
      "battle",
      "debrief",
    ]);
  });
});

describe("level list validation", () => {
  it("ignores mutation of the caller's list after creation", () => {
    const levels = ["a", "b"];
    const h = harness(levels);
    const app = createApp(h.deps);
    levels.splice(0, levels.length, "z");
    for (const event of [...toWon]) app.dispatch(event);
    expect(app.dispatch({ type: "continue" })).toMatchObject({ screen: "briefing", levelId: "b" });
  });

  it("rejects an empty list", () => {
    expect(() => createApp(harness([]).deps)).toThrow(RangeError);
  });

  it("rejects duplicate ids", () => {
    expect(() => createApp(harness(["a", "b", "a"]).deps)).toThrow(RangeError);
  });
});

describe("state immutability", () => {
  it("freezes the initial title state", () => {
    expect(Object.isFrozen(createApp(harness().deps).state())).toBe(true);
  });

  it("does not let callers mutate the machine through the returned state", () => {
    const app = drive(harness(), ...toBriefing);
    const returned = app.state() as { levelId: string };
    expect(() => {
      returned.levelId = "hacked";
    }).toThrow(TypeError);
    expect(app.state()).toMatchObject({ levelId: "dunes-7" });
  });
});

const allEvents: AppEvent[] = [
  { type: "start" },
  { type: "selectHouse", houseId: "house-x" },
  { type: "begin" },
  { type: "victory" },
  { type: "defeat" },
  { type: "continue" },
  { type: "retry" },
  { type: "quit" },
];

const legal: Record<string, { events: AppEvent["type"][]; path: AppEvent[] }> = {
  title: { events: ["start"], path: [] },
  houseSelect: { events: ["selectHouse"], path: [{ type: "start" }] },
  briefing: { events: ["begin"], path: toBriefing },
  battle: { events: ["victory", "defeat"], path: toBattle },
  won: { events: ["continue", "retry"], path: toWon },
  lost: { events: ["retry", "quit"], path: toLost },
};

describe("illegal events", () => {
  for (const [name, { events, path }] of Object.entries(legal)) {
    for (const event of allEvents.filter((e) => !events.some((t) => t === e.type))) {
      it(`${name} ignores ${event.type}`, () => {
        const h = harness();
        const app = drive(h, ...path);
        const before = app.state();
        const shownBefore = h.shown.length;
        const battlesBefore = h.battles.length;
        const savedBefore = h.saved.length;
        expect(() => {
          app.dispatch(event);
        }).not.toThrow();
        expect(app.state()).toEqual(before);
        expect(h.shown).toHaveLength(shownBefore);
        expect(h.battles).toHaveLength(battlesBefore);
        expect(h.saved).toHaveLength(savedBefore);
      });
    }
  }
});
