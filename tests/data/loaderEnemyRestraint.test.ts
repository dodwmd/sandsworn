import { describe, expect, it } from "vitest";
import { patch, unit, type Raw, type RawData } from "./loaderFixtures";
import { problemsFor } from "./loaderHelpers";

const HAULER = "hauler";

function patchRestraint(data: RawData, restraint: Raw): void {
  const enemy = data.levels[0].enemy as Raw;
  patch(data.levels, 0, { enemy: { ...enemy, restraint } });
}

function withHauler(data: RawData): void {
  data.units.push(unit(HAULER, "infantry", 900, { producedBy: ["barracks"] }));
  data.structures.forEach((structure, i) => {
    if (structure.id === "barracks") patch(data.structures, i, { produces: [HAULER] });
  });
  data.factions.forEach((_, i) => {
    patch(data.factions, i, { units: ["harvester", "trooper", HAULER] });
  });
}

const gate = { homeRadius: 8, fallbackTick: 1000 };

describe("enemy.restraint references", () => {
  it.each<[string, Raw, string[]]>([
    [
      "rejects an unknown probe unit",
      { probe: { tick: 100, units: ["ghost"] } },
      ["levels[0].enemy.restraint.probe.units", "ghost"],
    ],
    [
      "rejects an unknown defence structure",
      { defence: { structure: "ghost", max: 1 } },
      ["levels[0].enemy.restraint.defence.structure"],
    ],
  ])("%s", (_name, restraint, fragments) => {
    const problems = problemsFor((d) => {
      patchRestraint(d, { ...gate, ...restraint });
    });
    expect(problems).toHaveLength(1);
    for (const fragment of fragments) expect(problems[0]).toContain(fragment);
  });

  it.each<[string, (d: RawData) => void, string[]]>([
    [
      "accepts a probe of a unit the yard produces and a known defence",
      (d) => {
        patchRestraint(d, {
          ...gate,
          probe: { tick: 100, units: ["trooper"] },
          defence: { structure: "turret", max: 2 },
        });
      },
      [],
    ],
    [
      "rejects a probe unit with no producer in the build order",
      (d) => {
        withHauler(d);
        patchRestraint(d, { ...gate, probe: { tick: 100, units: [HAULER] } });
        patch(d.levels, 0, { enemy: { ...(d.levels[0].enemy as Raw), buildOrder: ["power"] } });
      },
      [
        "levels[0].enemy.restraint.probe.units: 'hauler' has no producer in the build order or starting structures of 'ember'",
      ],
    ],
  ])("%s", (_name, mutate, messages) => {
    expect(problemsFor(mutate)).toEqual(messages);
  });
});
