import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { installGameSystems } from "../../src/sim/gameSystems";
import { Sim } from "../../src/sim/tick";
import { createWorld, type Player } from "../../src/sim/world";
import { requireLevel, spawnShipped } from "../unit/support/shippedData";

const SIZE = 40;
const SIEGE_TICKS = 700;
const ENEMY_YARD = { x: 10, y: 8 };
const ARTILLERY = { x: 11, y: 21 };
const MAX_ORDERS_PER_SIEGE = 2;

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const players: Player[] = [
  { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "tessarine", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

function siege(): Sim {
  const sim = new Sim(createWorld({ width: SIZE, height: SIZE, seed: 7, players }));
  installGameSystems(sim, data, requireLevel(data, "level-01"));
  const put = (id: string, owner: number, at: { x: number; y: number }): number =>
    spawnShipped(sim, defs, id, { owner, ...at });
  put("yard", 0, { x: 30, y: 34 });
  const yard = put("yard", 1, ENEMY_YARD);
  put("infantry", 1, { x: 17, y: 8 });
  put("infantry", 1, { x: 18, y: 9 });
  put("scout-buggy", 1, { x: 19, y: 8 });
  const gun = put("artillery", 0, ARTILLERY);
  sim.submit({ type: "attack", unitIds: [gun], targetId: yard }, 0);
  for (let tick = 0; tick < SIEGE_TICKS; tick++) sim.step();
  return sim;
}

describe("a siege the defenders cannot answer", () => {
  const sim = siege();
  const orders = sim.generatedLog.filter(({ command }) => command.type === "attackMove");

  it("damages the yard from out of the defenders' sight", () => {
    const yard = [...sim.world.store.alive()].find((id) => sim.world.store.owner[id] === 1);
    expect(yard).toBeDefined();
    expect(sim.world.store.hp[yard ?? 0]).toBeLessThan(3000);
  });

  it("orders the defenders to the yard only a few times, not once per hit", () => {
    expect(orders.length).toBeGreaterThanOrEqual(1);
    expect(orders.length).toBeLessThanOrEqual(MAX_ORDERS_PER_SIEGE);
  });
});
