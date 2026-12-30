import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { LoggedCommand } from "../../src/sim/commands";
import { createDefLookup } from "../../src/sim/defs";
import { toInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import type { SimEvent } from "../../src/sim/world";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { expectGolden, probeHashes } from "../golden/golden";
import { requireLevel, spawnShipped, withoutWyrms } from "../unit/support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = {
  ...withoutWyrms(requireLevel(data, "level-01")),
  startingUnits: { player: [], enemy: [] },
};
const RALLY = { x: 30, y: 75 };
const TICKS = 340;
const SET_TICK = 5;
const FIRST_QUEUE_TICK = 6;
const CLEAR_TICK = 200;
const SECOND_QUEUE_TICK = 201;
const REJECTED_TICK = 10;
const HASH_STRIDE = 10;
const PROBES = [SET_TICK, REJECTED_TICK + 1, CLEAR_TICK - 1, TICKS - 1];

interface Played {
  sim: Sim;
  hashes: string[];
  events: SimEvent[];
  rallied: number[];
  barracks: number;
}

function play(): Played {
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 7 },
    level,
  );
  const barracks = spawnShipped(sim, defs, "barracks", { owner: 0, x: 24, y: 70 });
  const power = spawnShipped(sim, defs, "power", { owner: 0, x: 32, y: 70 });
  const queue = { type: "queueUnit", player: 0, producerId: barracks, unitId: "infantry" } as const;
  const commands: LoggedCommand[] = [
    { tick: SET_TICK, player: 0, command: { type: "setRally", producerId: barracks, ...RALLY } },
    { tick: FIRST_QUEUE_TICK, player: 0, command: queue },
    { tick: REJECTED_TICK, player: 0, command: { type: "setRally", producerId: power, ...RALLY } },
    { tick: CLEAR_TICK, player: 0, command: { type: "clearRally", producerId: barracks } },
    { tick: SECOND_QUEUE_TICK, player: 0, command: queue },
  ];
  const hashes: string[] = [];
  const events: SimEvent[] = [];
  const rallied: number[] = [];
  for (let tick = 0; tick < TICKS; tick++) {
    for (const entry of commands.filter((candidate) => candidate.tick === tick)) {
      sim.submit(entry.command, entry.player);
    }
    for (const event of sim.step()) {
      events.push(event);
      if (event.type === "buildComplete") rallied.push(event.id);
    }
    hashes.push(PROBES.includes(tick) || tick % HASH_STRIDE === 0 ? hashWorld(sim.world) : "");
  }
  return { sim, hashes, events, rallied, barracks };
}

const tileOf = (sim: Sim, id: number): [number, number] => [
  toInt(sim.world.store.x[id]),
  toInt(sim.world.store.y[id]),
];

describe("a rally point in a replay", () => {
  const first = play();

  it("sends the first unit to the rally cell and leaves the later one at the exit", () => {
    const [walker, idler] = first.rallied;
    const [x, y] = tileOf(first.sim, walker);
    expect(Math.max(Math.abs(x - RALLY.x), Math.abs(y - RALLY.y))).toBeLessThanOrEqual(1);
    expect(first.sim.world.store.order[walker]).toBe(Order.Idle);
    expect(first.sim.world.store.order[idler]).toBe(Order.Idle);
    expect(tileOf(first.sim, idler)).toEqual([24, 72]);
  });

  it("rejects the rally on a structure that trains nothing, once", () => {
    const rejections = first.events.filter(
      (event) => event.type === "commandRejected" && event.player === 0,
    );
    expect(rejections).toEqual([{ type: "commandRejected", reason: "notProducer", player: 0 }]);
  });

  it("drops the rally when cleared", () => {
    expect(first.sim.world.production.rally.size).toBe(0);
  });

  it("replays to identical hashes every ten ticks and at the probes", () => {
    expect(play().hashes).toEqual(first.hashes);
  });

  it("matches the pinned golden hashes", () => {
    expectGolden("rally.replay", probeHashes(first.hashes, PROBES));
  });
});
