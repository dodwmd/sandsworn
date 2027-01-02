import { describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { toInt } from "../../src/sim/fixed";
import { installGameSystems } from "../../src/sim/gameSystems";
import { Sim } from "../../src/sim/tick";
import { createWorld } from "../../src/sim/world";
import { requireLevel, spawnShipped } from "./support/shippedData";

const MOVE_VIBRATION = 9;
const ALERT_COOLDOWN = 40;
const WEAPON_COOLDOWN = 12;
const FIRST_DUE_TICK = Math.ceil(ALERT_COOLDOWN / WEAPON_COOLDOWN) * WEAPON_COOLDOWN;

vi.mock("../../src/data/rules.json", () => ({
  default: {
    lowPowerBuildSpeed: 500,
    queueLimit: 5,
    orderQueueLimit: 2,
    moveVibration: 9,
    disturbanceTicks: 400,
    disturbanceCellSize: 4,
    disturbanceRange: 16000,
    slabCost: 20,
    sellRefundPercent: 50,
    repairCostPercent: 25,
    repairHpPerSecond: 20,
    replacementHarvester: { intervalTicks: 1200, harvester: "harvester", lifter: "lifter" },
    wyrmAlert: { bannerTicks: 100, minimapPingTicks: 200 },
    assetAlert: { cooldownTicks: 40, minimapPingTicks: 240 },
    idleResponse: { range: 16000, scanTicks: 10 },
  },
}));

describe("installGameSystems with other rules", () => {
  it("emits the moveVibration of rules.json, whatever its value", () => {
    const data = loadGameData(rawGameContent);
    const players = [
      { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
    ];
    const sim = new Sim(createWorld({ width: 32, height: 32, seed: 1, players }));
    installGameSystems(sim, data, requireLevel(data, "level-01"));
    const walker = spawnShipped(sim, createDefLookup(data), "infantry", { owner: 0, x: 5, y: 2 });
    sim.submit({ type: "move", unitIds: [walker], x: 12, y: 2 }, 0);
    sim.step();
    expect(sim.world.vibration.at(toInt(sim.world.store.x[walker]), 2)).toBe(MOVE_VIBRATION);
  });

  it("caps queued legs at the orderQueueLimit of rules.json", () => {
    const data = loadGameData(rawGameContent);
    const players = [
      { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
    ];
    const sim = new Sim(createWorld({ width: 32, height: 32, seed: 1, players }));
    installGameSystems(sim, data, requireLevel(data, "level-01"));
    const walker = spawnShipped(sim, createDefLookup(data), "infantry", { owner: 0, x: 5, y: 2 });
    sim.submit({ type: "move", unitIds: [walker], x: 12, y: 2 }, 0);
    const reasons = [3, 4, 5].map((y) => {
      sim.submit({ type: "move", unitIds: [walker], x: 12, y, queued: true }, 0);
      return sim
        .step()
        .flatMap((event) => (event.type === "commandRejected" ? [event.reason] : []));
    });
    expect(reasons).toEqual([[], [], ["orderQueueFull"]]);
  });

  it("spaces assetAttacked by the assetAlert cooldown of rules.json", () => {
    const data = loadGameData(rawGameContent);
    const players = [
      { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
      { id: 1, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
    ];
    const sim = new Sim(createWorld({ width: 32, height: 32, seed: 1, players }));
    installGameSystems(sim, data, requireLevel(data, "level-01"));
    const defs = createDefLookup(data);
    spawnShipped(sim, defs, "infantry", { owner: 0, x: 2, y: 3 });
    spawnShipped(sim, defs, "infantry", { owner: 1, x: 5, y: 5 });
    const alertTicks: number[] = [];
    for (let tick = 0; tick <= FIRST_DUE_TICK * 2; tick++) {
      const struck = sim
        .step()
        .filter((event) => event.type === "assetAttacked" && event.owner === 1);
      if (struck.length > 0) alertTicks.push(tick);
    }
    expect(alertTicks).toEqual([0, FIRST_DUE_TICK, FIRST_DUE_TICK * 2]);
  });
});
