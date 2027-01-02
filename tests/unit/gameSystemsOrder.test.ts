import { describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { installGameSystems } from "../../src/sim/gameSystems";
import { Sim } from "../../src/sim/tick";
import { createWorld } from "../../src/sim/world";
import { requireLevel } from "./support/shippedData";

const installed = vi.hoisted((): string[] => []);

async function recording(
  load: () => Promise<unknown>,
  installer: string,
): Promise<Record<string, unknown>> {
  const actual = (await load()) as Record<string, unknown>;
  const real = actual[installer] as (...args: unknown[]) => void;
  return {
    ...actual,
    [installer]: (...args: unknown[]) => {
      installed.push(installer);
      real(...args);
    },
  };
}

vi.mock("../../src/sim/movement", (load) => recording(load, "installMovement"));
vi.mock("../../src/sim/flight", (load) => recording(load, "installFlight"));
vi.mock("../../src/sim/lift/lifter", (load) => recording(load, "installLifter"));
vi.mock("../../src/sim/wyrm/vibrationEmitter", (load) => recording(load, "installVibration"));
vi.mock("../../src/sim/wyrm/wyrm", (load) => recording(load, "installWyrms"));
vi.mock("../../src/sim/wyrm/wyrmDisturbance", (load) => recording(load, "installWyrmDisturbance"));
vi.mock("../../src/sim/combat", (load) => recording(load, "installCombat"));
vi.mock("../../src/sim/victory", (load) => recording(load, "installVictory"));
vi.mock("../../src/sim/economy", (load) => recording(load, "installEconomy"));
vi.mock("../../src/sim/autoHarvest", (load) => recording(load, "installAutoHarvest"));
vi.mock("../../src/sim/production", (load) => recording(load, "installProduction"));
vi.mock("../../src/sim/stormSystem", (load) => recording(load, "installStorm"));
vi.mock("../../src/sim/enemy/enemyAi", (load) => recording(load, "installEnemyAi"));
vi.mock("../../src/sim/orderQueueSystem", (load) => recording(load, "installOrderQueue"));
vi.mock("../../src/sim/fogSystem", (load) => recording(load, "installFog"));

describe("installGameSystems order", () => {
  it("installs movement, flight, lifter, vibration, wyrms, wyrm disturbance, combat, victory, economy, auto-harvest, production, storm, the enemy AI, the order queue, then the fog layer", () => {
    const data = loadGameData(rawGameContent);
    const players = [
      { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
    ];
    const sim = new Sim(createWorld({ width: 32, height: 32, seed: 1, players }));
    installGameSystems(sim, data, requireLevel(data, "level-01"));
    expect(installed).toEqual([
      "installMovement",
      "installFlight",
      "installLifter",
      "installVibration",
      "installWyrms",
      "installWyrmDisturbance",
      "installCombat",
      "installVictory",
      "installEconomy",
      "installAutoHarvest",
      "installProduction",
      "installStorm",
      "installEnemyAi",
      "installOrderQueue",
      "installFog",
    ]);
  });
});
