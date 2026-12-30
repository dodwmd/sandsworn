import { describe, expect, it } from "vitest";
import { planEnemyCommands } from "../../src/ai/enemy";
import type { AiCommand } from "../../src/ai/types";
import { built, snapshot, unit } from "./support/aiFixtures";
import {
  PROBE_DONE,
  economy,
  harvester,
  restrained,
  run,
  waveForce,
} from "./support/restraintFixtures";

describe("spending while the gate is shut", () => {
  const saturated = [harvester, ...waveForce, unit(44, "infantry")];
  const rich = { supplies: 2000, units: saturated };
  const guardPosts = (commands: AiCommand[]): AiCommand[] =>
    commands.filter((c) => c.type === "queueStructure" && c.structureId === "emplacement");
  const post = { type: "queueStructure", player: 2, structureId: "emplacement" };

  it("builds a defence once spare units are full and the bank is above the threshold", () => {
    expect(guardPosts(run(1000, rich).commands)).toEqual([post]);
  });

  it("builds none while the bank is at the threshold", () => {
    expect(guardPosts(run(1000, { ...rich, supplies: 500 }).commands)).toEqual([]);
  });

  it("stops at the configured maximum, counting queued and owned ones", () => {
    const owned = built("power", "refinery", "barracks", "factory", "emplacement");
    const full = { ...rich, structures: owned };
    expect(guardPosts(run(1000, full).commands)).toEqual([post]);
    const queued = { ...full, pendingStructures: [{ defId: "emplacement", remaining: 0 }] };
    expect(guardPosts(run(1000, queued).commands)).toEqual([]);
  });

  it("builds none while the build order is unfinished", () => {
    const dear = restrained.structures.map((x) => (x.id === "factory" ? { ...x, cost: 5000 } : x));
    const longer = {
      ...restrained,
      structures: dear,
      buildOrder: [...restrained.buildOrder, "factory"],
    };
    const snap = snapshot({ ...rich, structures: built("power", "refinery", "barracks") });
    const commands = planEnemyCommands(snap, longer, 1000, PROBE_DONE).commands;
    expect(guardPosts(commands)).toEqual([]);
  });

  it("builds none it cannot afford, even above the surplus threshold", () => {
    const cheap = { ...restrained, surplus: { ...restrained.surplus, bankThreshold: 0 } };
    const snap = snapshot({ ...rich, supplies: 199, structures: economy });
    const commands = planEnemyCommands(snap, cheap, 1000, PROBE_DONE).commands;
    expect(guardPosts(commands)).toEqual([]);
  });

  it("builds none while its requirement is missing", () => {
    const needy = {
      ...restrained,
      buildOrder: ["power"],
      structures: restrained.structures.map((s) =>
        s.id === "emplacement" ? { ...s, requires: ["factory"] } : s,
      ),
    };
    const snap = snapshot({ ...rich, structures: built("power") });
    expect(guardPosts(planEnemyCommands(snap, needy, 1000, PROBE_DONE).commands)).toEqual([]);
  });

  it("builds none that has no free site", () => {
    const blocked = { ...rich, unplaceableStructures: ["emplacement"] };
    expect(guardPosts(run(1000, blocked).commands)).toEqual([]);
  });

  it("builds none once the gate has opened in an earlier think", () => {
    const open = { ...PROBE_DONE, launchedWaves: restrained.waves.length, contactTick: 100 };
    expect(guardPosts(run(1000, rich, open).commands)).toEqual([]);
  });

  it("builds none in the very think the gate opens", () => {
    const sent = { ...PROBE_DONE, launchedWaves: restrained.waves.length };
    expect(guardPosts(run(1000, { ...rich, engaged: true }, sent).commands)).toEqual([]);
  });
});
