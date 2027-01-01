import { describe, expect, it } from "vitest";
import { loadGameData } from "../../src/data/loader";
import {
  beat,
  kinds,
  level,
  patch,
  unit,
  validData,
  type Raw,
  type RawData,
} from "./loaderFixtures";
import { expectProblem, messageFor, problemsFor } from "./loaderHelpers";

type Target = [keyof RawData, number];
type PatchRow = [string, Target, Raw, string];

function expectPatched([collection, index]: Target, change: Raw, message: string): void {
  expectProblem((d) => {
    patch(d[collection], index, change);
  }, message);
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
    expect(message).toContain("units[2].id: duplicate id 'trooper' (first at units[1])");
    expect(message).toContain("structures[1].requires: unknown structure 'ghost'");
  });

  describe("schema errors", () => {
    it.each<[string, string[], string[]]>([
      ["names the collection, index and field", ["factions[1].color: color must be #rrggbb"], []],
      [
        "reports only schema errors without cascading reference noise",
        ["(1 problems)"],
        ["unknown faction 'ember'"],
      ],
    ])("%s", (_name, present, absent) => {
      const message = messageFor((d) => {
        patch(d.factions, 1, { color: "green" });
      });
      for (const fragment of present) expect(message).toContain(fragment);
      for (const fragment of absent) expect(message).not.toContain(fragment);
    });

    it.each([null, [], "text", 7])("reports non-object game data %j as a problem", (raw) => {
      expect(() => loadGameData(raw)).toThrow(
        "Invalid game data (1 problems):\n- game data: expected an object",
      );
    });

    it("rejects a collection that is not an array", () => {
      const raw = { ...validData(), units: "nope" };
      expect(() => loadGameData(raw)).toThrow(/units: .*expected array/);
    });
  });

  describe("duplicate ids", () => {
    it.each([
      ["factions", "ash", 2, 0],
      ["structures", "turret", 5, 4],
      ["units", "harvester", 2, 0],
      ["levels", "dunes", 1, 0],
      ["story", "dunes-ash-briefing", 6, 0],
    ] as const)("rejects duplicate %s id", (key, id, index, first) => {
      expectProblem(
        (d) => {
          d[key].push({ ...d[key].find((e) => e.id === id) });
        },
        `${key}[${String(index)}].id: duplicate id '${id}' (first at ${key}[${String(first)}])`,
      );
    });

    it("keeps the first entry when ids collide", () => {
      expect(
        problemsFor((d) => {
          d.units.push(unit("harvester", "infantry", 1));
        }),
      ).toEqual(["units[2].id: duplicate id 'harvester' (first at units[0])"]);
    });
  });

  describe("cross references", () => {
    it.each<PatchRow>([
      [
        "rejects faction referencing unknown structure",
        ["factions", 0],
        { structures: ["yard", "refinery", "barracks", "turret", "tower"] },
        "factions[0].structures: unknown structure 'tower'",
      ],
      [
        "rejects faction referencing unknown unit",
        ["factions", 1],
        { units: ["harvester", "trooper", "drone"] },
        "factions[1].units: unknown unit 'drone'",
      ],
      [
        "rejects structure producing unknown unit",
        ["structures", 3],
        { produces: ["trooper", "golem"] },
        "structures[3].produces: unknown unit 'golem'",
      ],
      [
        "rejects structure requiring unknown structure",
        ["structures", 2],
        { requires: ["reactor"] },
        "structures[2].requires: unknown structure 'reactor'",
      ],
      [
        "rejects structure factionOnly unknown faction",
        ["structures", 4],
        { factionOnly: "frost" },
        "structures[4].factionOnly: unknown faction 'frost'",
      ],
      [
        "rejects unit producedBy unknown structure",
        ["units", 1],
        { producedBy: ["barracks", "hangar"] },
        "units[1].producedBy: unknown structure 'hangar'",
      ],
      [
        "rejects level storyRefs to unknown story beats",
        ["levels", 0],
        { storyRefs: ["missing-beat"] },
        "levels[0].storyRefs: unknown story beat 'missing-beat'",
      ],
    ])("%s", (_name, target, change, message) => {
      expectPatched(target, change, message);
    });

    it.each<[string, (d: RawData) => void, string[]]>([
      [
        "rejects level enemy faction, build order and waves with unknown ids",
        (d) => {
          patch(d.levels, 0, {
            enemy: {
              faction: "frost",
              start: { x: 3, y: 2 },
              buildOrder: ["power", "bunker"],
              waves: [{ tick: 900, units: ["wraith"] }],
            },
          });
        },
        [
          "levels[0].enemy.faction: unknown faction 'frost'",
          "levels[0].enemy.buildOrder: unknown structure 'bunker'",
          "levels[0].enemy.waves[0].units: unknown unit 'wraith'",
        ],
      ],
      [
        "rejects story beat for unknown level or faction",
        (d) => {
          d.story.push(beat("canyon", "ash", "briefing"));
          d.story.push(beat("dunes", "frost", "briefing"));
        },
        ["story[6].levelId: unknown level 'canyon'", "story[7].factionId: unknown faction 'frost'"],
      ],
    ])("%s", (_name, mutate, fragments) => {
      const message = messageFor(mutate);
      for (const fragment of fragments) expect(message).toContain(fragment);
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
          s.function === fn ? { ...s, function: "special", refine: undefined } : s,
        );
      }, `factions[0] 'ash': cannot build a ${label}`);
    });

    it.each(["barracks", "factory", "airpad"])("accepts %s as production structure", (fn) => {
      const data = validData();
      patch(data.structures, 3, { function: fn });
      expect(() => loadGameData(data)).not.toThrow();
    });

    it.each<PatchRow>([
      [
        "ignores a refinery reserved for another faction",
        ["structures", 2],
        { factionOnly: "ember" },
        "factions[0] 'ash': cannot build a refinery",
      ],
      [
        "ignores a structure whose requirements the faction cannot build",
        ["factions", 1],
        { structures: ["yard", "refinery", "barracks", "turret"] },
        "factions[1] 'ember': cannot build a refinery",
      ],
      [
        "requires the harvester class, not just any unit with harvest data",
        ["units", 0],
        { class: "vehicle" },
        "factions[0] 'ash': cannot field a harvester",
      ],
      [
        "ignores a harvester producer reserved for another faction",
        ["structures", 0],
        { factionOnly: "ember" },
        "factions[0] 'ash': cannot field a harvester",
      ],
      [
        "only counts structures the faction owns",
        ["factions", 1],
        { structures: ["yard", "power", "barracks", "turret"] },
        "factions[1] 'ember': cannot build a refinery",
      ],
      [
        "requires a harvester unit",
        ["factions", 0],
        { units: ["trooper"] },
        "factions[0] 'ash': cannot field a harvester",
      ],
      [
        "requires the harvester to carry harvest data",
        ["units", 0],
        { harvest: undefined },
        "factions[0] 'ash': cannot field a harvester",
      ],
    ])("%s", (_name, target, change, message) => {
      expectPatched(target, change, message);
    });

    it("counts a refinery reserved for the faction itself", () => {
      expect(
        problemsFor((d) => {
          patch(d.structures, 2, { factionOnly: "ash" });
        }),
      ).toEqual(["factions[1] 'ember': cannot build a refinery"]);
    });

    it("requires the harvester to be produced by a structure the faction builds", () => {
      expectProblem((d) => {
        patch(d.units, 0, { producedBy: ["turret"] });
        patch(d.structures, 0, { produces: [] });
        patch(d.structures, 4, { factionOnly: "ember" });
      }, "factions[0] 'ash': cannot field a harvester");
    });

    it.each<[string, (data: RawData) => void]>([
      [
        "accepts a harvester only listed in a structure's produces",
        (data) => {
          patch(data.units, 0, { producedBy: [] });
        },
      ],
      [
        "accepts a harvester only listed in its own producedBy",
        (data) => {
          patch(data.structures, 0, { produces: ["trooper"] });
          patch(data.units, 0, { producedBy: ["yard"] });
        },
      ],
    ])("%s", (_name, mutate) => {
      const data = validData();
      mutate(data);
      expect(() => loadGameData(data)).not.toThrow();
    });
  });

  describe("story coverage", () => {
    it.each(kinds)("requires %s per faction", (kind) => {
      expectProblem((d) => {
        d.story = d.story.filter((b) => !(b.factionId === "ember" && b.kind === kind));
      }, `story: level 'dunes' faction 'ember' is missing a ${kind}`);
    });

    it("rejects two beats with the same level, faction and kind", () => {
      expect(
        problemsFor((d) => {
          d.story.push({ ...beat("dunes", "ash", "briefing"), id: "second-briefing" });
        }),
      ).toEqual([
        "story[6]: duplicate briefing for level 'dunes' faction 'ash' (first at story[0])",
      ]);
    });

    it("requires coverage for every level", () => {
      expectProblem((d) => {
        d.levels.push(level("canyon", []));
      }, "story: level 'canyon' faction 'ash' is missing a briefing");
    });
  });
});
