import { describe, expect, it } from "vitest";
import { loadGameData } from "../../src/data/loader";
import {
  beat,
  kinds,
  level,
  patch,
  tiles,
  unit,
  validData,
  type Raw,
  type RawData,
} from "./loaderFixtures";

function messageFor(mutate: (data: RawData) => void): string {
  const data = validData();
  mutate(data);
  try {
    loadGameData(data);
  } catch (error) {
    return (error as Error).message;
  }
  return "";
}

function expectProblem(mutate: (data: RawData) => void, expected: string): void {
  expect(messageFor(mutate)).toContain(expected);
}

function patchLevelMap(data: RawData, map: Raw): void {
  patch(data.levels, 0, { map });
}

describe("loadGameData", () => {
  it("returns id-indexed maps for valid data", () => {
    const data = loadGameData(validData());
    expect([...data.factions.keys()]).toEqual(["ash", "ember"]);
    expect(data.structures.get("turret")?.cost).toBe(500);
    expect(data.units.get("trooper")?.cost).toBe(800);
    expect(data.levels.get("dunes")?.startingSupplies).toBe(1500);
    expect(data.story.get("dunes-ash-briefing")?.title).toBe("briefing for ash");
  });

  it("lists every problem in one error", () => {
    const message = messageFor((d) => {
      d.units.push(unit("trooper", "infantry", 801));
      patch(d.structures, 1, { requires: ["ghost"] });
    });
    expect(message).toContain("units: duplicate id 'trooper'");
    expect(message).toContain("structures[1].requires: unknown structure 'ghost'");
  });

  describe("schema errors", () => {
    it("names the collection, index and field", () => {
      expectProblem((d) => {
        patch(d.factions, 1, { color: "green" });
      }, "factions[1].color: color must be #rrggbb");
    });

    it("reports only schema errors without cascading reference noise", () => {
      const message = messageFor((d) => {
        patch(d.factions, 1, { color: "green" });
      });
      expect(message).toContain("(1 problems)");
      expect(message).not.toContain("unknown faction 'ember'");
    });

    it("rejects a collection that is not an array", () => {
      const raw = { ...validData(), units: "nope" };
      expect(() => loadGameData(raw)).toThrow(/units: .*expected array/);
    });
  });

  describe("duplicate ids", () => {
    it.each([
      ["factions", "ash"],
      ["structures", "turret"],
      ["units", "harvester"],
      ["levels", "dunes"],
      ["story", "dunes-ash-briefing"],
    ] as const)("rejects duplicate %s id", (key, id) => {
      expectProblem((d) => {
        d[key].push({ ...d[key].find((e) => e.id === id) });
      }, `${key}: duplicate id '${id}'`);
    });
  });

  describe("cross references", () => {
    it("rejects faction referencing unknown structure", () => {
      expectProblem((d) => {
        patch(d.factions, 0, { structures: ["yard", "refinery", "barracks", "turret", "tower"] });
      }, "factions[0].structures: unknown structure 'tower'");
    });

    it("rejects faction referencing unknown unit", () => {
      expectProblem((d) => {
        patch(d.factions, 1, { units: ["harvester", "trooper", "drone"] });
      }, "factions[1].units: unknown unit 'drone'");
    });

    it("rejects structure producing unknown unit", () => {
      expectProblem((d) => {
        patch(d.structures, 3, { produces: ["trooper", "golem"] });
      }, "structures[3].produces: unknown unit 'golem'");
    });

    it("rejects structure requiring unknown structure", () => {
      expectProblem((d) => {
        patch(d.structures, 2, { requires: ["reactor"] });
      }, "structures[2].requires: unknown structure 'reactor'");
    });

    it("rejects structure factionOnly unknown faction", () => {
      expectProblem((d) => {
        patch(d.structures, 4, { factionOnly: "frost" });
      }, "structures[4].factionOnly: unknown faction 'frost'");
    });

    it("rejects unit producedBy unknown structure", () => {
      expectProblem((d) => {
        patch(d.units, 1, { producedBy: ["barracks", "hangar"] });
      }, "units[1].producedBy: unknown structure 'hangar'");
    });

    it("rejects level enemy faction, build order and waves with unknown ids", () => {
      const message = messageFor((d) => {
        patch(d.levels, 0, {
          enemy: {
            faction: "frost",
            start: { x: 3, y: 2 },
            buildOrder: ["power", "bunker"],
            waves: [{ tick: 900, units: ["wraith"] }],
          },
        });
      });
      expect(message).toContain("levels[0].enemy.faction: unknown faction 'frost'");
      expect(message).toContain("levels[0].enemy.buildOrder: unknown structure 'bunker'");
      expect(message).toContain("levels[0].enemy.waves[0].units: unknown unit 'wraith'");
    });

    it("rejects level storyRefs to unknown story beats", () => {
      expectProblem((d) => {
        patch(d.levels, 0, { storyRefs: ["missing-beat"] });
      }, "levels[0].storyRefs: unknown story beat 'missing-beat'");
    });

    it("rejects story beat for unknown level or faction", () => {
      const message = messageFor((d) => {
        d.story.push(beat("canyon", "ash", "briefing"));
        d.story.push(beat("dunes", "frost", "briefing"));
      });
      expect(message).toContain("story[6].levelId: unknown level 'canyon'");
      expect(message).toContain("story[7].factionId: unknown faction 'frost'");
    });
  });

  describe("faction capabilities", () => {
    it.each([
      ["refinery", "refinery"],
      ["production structure", "barracks"],
      ["turret", "turret"],
    ])("requires a %s", (label, fn) => {
      expectProblem((d) => {
        d.structures = d.structures.map((s) =>
          s.function === fn ? { ...s, function: "special" } : s,
        );
      }, `factions[0] 'ash': cannot build a ${label}`);
    });

    it("accepts factory or airpad as production structure", () => {
      const data = validData();
      patch(data.structures, 3, { function: "airpad" });
      expect(() => loadGameData(data)).not.toThrow();
    });

    it("only counts structures the faction owns", () => {
      expectProblem((d) => {
        patch(d.factions, 1, { structures: ["yard", "power", "barracks", "turret"] });
      }, "factions[1] 'ember': cannot build a refinery");
    });

    it("requires a harvester unit", () => {
      expectProblem((d) => {
        patch(d.factions, 0, { units: ["trooper"] });
      }, "factions[0] 'ash': cannot field a harvester");
    });

    it("requires the harvester to carry harvest data", () => {
      expectProblem((d) => {
        patch(d.units, 0, { harvest: undefined });
      }, "factions[0] 'ash': cannot field a harvester");
    });
  });

  describe("levels", () => {
    it("rejects generator maps as not supported yet", () => {
      expectProblem((d) => {
        patchLevelMap(d, { width: 4, height: 3, generator: "noise", seed: 9 });
      }, "levels[0].map: generator maps are not supported yet");
    });

    it("rejects a level without glint fields", () => {
      expectProblem((d) => {
        patch(d.levels, 0, { glintFields: [] });
      }, "levels[0] 'dunes': no reachable glint field");
    });

    it("rejects glint fields with no glint tile in range", () => {
      expectProblem((d) => {
        patchLevelMap(d, {
          width: 4,
          height: 3,
          tiles: tiles.map((t) => (t === "glint" ? "sand" : t)),
        });
      }, "levels[0] 'dunes': no reachable glint field");
    });

    it("rejects glint fields whose glint is out of radius", () => {
      expectProblem((d) => {
        patch(d.levels, 0, { glintFields: [{ x: 0, y: 2, radius: 1, amount: 4000 }] });
      }, "levels[0] 'dunes': no reachable glint field");
    });

    it("accepts a glint field reaching a glint tile at its radius edge", () => {
      const data = validData();
      patch(data.levels, 0, { glintFields: [{ x: 1, y: 2, radius: 1, amount: 4000 }] });
      expect(() => loadGameData(data)).not.toThrow();
    });

    it("rejects a player start that is not on rock", () => {
      expectProblem((d) => {
        patch(d.levels, 0, { playerStart: { x: 2, y: 0 } });
      }, "levels[0] 'dunes': player start (2,0) is not rock");
    });

    it("rejects a player start outside the map", () => {
      expectProblem((d) => {
        patch(d.levels, 0, { playerStart: { x: 4, y: 1 } });
      }, "levels[0] 'dunes': player start (4,1) is outside the map");
    });
  });

  describe("story coverage", () => {
    it.each(kinds)("requires %s per faction", (kind) => {
      expectProblem((d) => {
        d.story = d.story.filter((b) => !(b.factionId === "ember" && b.kind === kind));
      }, `story: level 'dunes' faction 'ember' is missing a ${kind}`);
    });

    it("requires coverage for every level", () => {
      expectProblem((d) => {
        d.levels.push(level("canyon", []));
      }, "story: level 'canyon' faction 'ash' is missing a briefing");
    });
  });
});
