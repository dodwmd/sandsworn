import { describe, expect, it } from "vitest";
import { loadGameData } from "../../src/data/loader";
import { beat, kinds, level, patch, unit, validData } from "./loaderFixtures";
import { expectProblem, messageFor, patchLevelMap, problemsFor } from "./loaderHelpers";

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

    it("names the bad row and column when a tiled map has one unknown legend character", () => {
      const message = messageFor((d) => {
        patch(d.levels, 0, { map: { width: 4, height: 3, rows: ["##..", "#.x.", "..gg"] } });
      });
      expect(message).toContain("levels[0].map.rows[1]: unknown legend character 'x' at column 2");
      expect(message).not.toContain("Invalid input");
    });

    it("rejects a row of the wrong width", () => {
      expectProblem((d) => {
        patch(d.levels, 0, { map: { width: 4, height: 3, rows: ["##..", "#..", "..gg"] } });
      }, "levels[0].map.rows[1]: row is 3 characters wide, expected 4");
    });

    it("rejects a row count that differs from the height", () => {
      expectProblem((d) => {
        patch(d.levels, 0, { map: { width: 4, height: 3, rows: ["##..", "#..g"] } });
      }, "levels[0].map.rows: 2 rows, expected 3");
    });

    it("names the bad field when a generator map is invalid", () => {
      const message = messageFor((d) => {
        patchLevelMap(d, { width: 4, height: 3, generator: "noise", seed: 1.5 });
      });
      expect(message).toContain("levels[0].map.seed:");
    });

    it("reports row paths, not generator fields, when every row of a tiled map is invalid", () => {
      const message = messageFor((d) => {
        patch(d.levels, 0, { map: { width: 4, height: 3, rows: ["RRRR", "RRRR", "RRRR"] } });
      });
      expect(message).toContain("levels[0].map.rows[0]:");
      expect(message).toContain("levels[0].map.rows[2]:");
      expect(message).not.toContain("generator");
      expect(message).not.toContain("seed");
    });

    it("reports generator fields, not rows, when a generator map has two bad fields", () => {
      const message = messageFor((d) => {
        patchLevelMap(d, { width: 4, height: 3, generator: "", seed: 1.5 });
      });
      expect(message).toContain("levels[0].map.generator:");
      expect(message).toContain("levels[0].map.seed:");
      expect(message).not.toContain("rows");
    });

    it("asks for rows when a map has neither rows nor a generator", () => {
      const message = messageFor((d) => {
        patchLevelMap(d, { width: 4, height: 3 });
      });
      expect(message).toContain("levels[0].map.rows: Invalid input: expected array");
    });

    it("reports only the unrecognized key when a rows map also carries generator fields", () => {
      const problems = problemsFor((d) => {
        patchLevelMap(d, {
          width: 4,
          height: 3,
          rows: ["RRRR", "RRRR", "RRRR"],
          generator: "n",
          seed: 1,
        });
      });
      expect(problems).toEqual(['levels[0].map: Unrecognized key: "rows"']);
    });

    it("reports generator fields, not rows, when every generator field has the wrong type", () => {
      const problems = problemsFor((d) => {
        patchLevelMap(d, { width: "a", height: "b", generator: 1, seed: "s" });
      });
      expect(problems).toEqual([
        expect.stringMatching(/^levels\[0\]\.map\.width:/),
        expect.stringMatching(/^levels\[0\]\.map\.height:/),
        expect.stringMatching(/^levels\[0\]\.map\.generator:/),
        expect.stringMatching(/^levels\[0\]\.map\.seed:/),
      ]);
    });

    it("names the misspelled generator key as unrecognized and asks for the generator", () => {
      const problems = problemsFor((d) => {
        patchLevelMap(d, { width: 4, height: 3, generater: "noise", seed: 1 });
      });
      expect(problems).toEqual([
        "levels[0].map.generator: Invalid input: expected string, received undefined",
        'levels[0].map: Unrecognized key: "generater"',
      ]);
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

    it.each(["barracks", "factory", "airpad"])("accepts %s as production structure", (fn) => {
      const data = validData();
      patch(data.structures, 3, { function: fn });
      expect(() => loadGameData(data)).not.toThrow();
    });

    it("ignores a refinery reserved for another faction", () => {
      expectProblem((d) => {
        patch(d.structures, 2, { factionOnly: "ember" });
      }, "factions[0] 'ash': cannot build a refinery");
    });

    it("counts a refinery reserved for the faction itself", () => {
      expect(
        problemsFor((d) => {
          patch(d.structures, 2, { factionOnly: "ash" });
        }),
      ).toEqual(["factions[1] 'ember': cannot build a refinery"]);
    });

    it("ignores a structure whose requirements the faction cannot build", () => {
      expectProblem((d) => {
        patch(d.factions, 1, { structures: ["yard", "refinery", "barracks", "turret"] });
      }, "factions[1] 'ember': cannot build a refinery");
    });

    it("requires the harvester to be produced by a structure the faction builds", () => {
      expectProblem((d) => {
        patch(d.units, 0, { producedBy: ["turret"] });
        patch(d.structures, 0, { produces: [] });
        patch(d.structures, 4, { factionOnly: "ember" });
      }, "factions[0] 'ash': cannot field a harvester");
    });

    it("accepts a harvester only listed in a structure's produces", () => {
      const data = validData();
      patch(data.units, 0, { producedBy: [] });
      expect(() => loadGameData(data)).not.toThrow();
    });

    it("accepts a harvester only listed in its own producedBy", () => {
      const data = validData();
      patch(data.structures, 0, { produces: [] });
      patch(data.units, 0, { producedBy: ["yard"] });
      expect(() => loadGameData(data)).not.toThrow();
    });

    it("requires the harvester class, not just any unit with harvest data", () => {
      expectProblem((d) => {
        patch(d.units, 0, { class: "vehicle" });
      }, "factions[0] 'ash': cannot field a harvester");
    });

    it("ignores a harvester producer reserved for another faction", () => {
      expectProblem((d) => {
        patch(d.structures, 0, { factionOnly: "ember" });
      }, "factions[0] 'ash': cannot field a harvester");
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
