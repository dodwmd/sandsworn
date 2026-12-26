import { describe, expect, it } from "vitest";
import {
  createApp,
  type App,
  type AppDeps,
  type AppEvent,
  type AppState,
} from "../../src/game/app";
import type { CampaignProgress } from "../../src/game/progress";

const LEVELS = ["dunes-7", "ridge-3", "pit-9"];

interface BattleCall {
  levelId: string;
  houseId: string;
}

interface Harness {
  deps: AppDeps;
  shown: AppState[];
  battles: BattleCall[];
  saved: CampaignProgress[];
}

function harness(levelIds: readonly string[] = LEVELS): Harness {
  const shown: AppState[] = [];
  const battles: BattleCall[] = [];
  const saved: CampaignProgress[] = [];
  const stored: CampaignProgress = {
    version: 1,
    completedLevels: { "old-1": ["house-z"] },
    lastFaction: "house-z",
  };
  const deps: AppDeps = {
    levelIds,
    presenter: { show: (state) => shown.push(state) },
    progress: {
      load: () => stored,
      save: (progress) => saved.push(progress),
    },
    startBattle: (levelId, houseId) => battles.push({ levelId, houseId }),
  };
  return { deps, shown, battles, saved };
}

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
      outcome: "won",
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
      outcome: "lost",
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
  won: { events: ["continue"], path: toWon },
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
