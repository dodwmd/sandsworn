import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { LoggedCommand } from "../../src/sim/commands";
import { createDefLookup } from "../../src/sim/defs";
import { hashWorld } from "../../src/sim/hash";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { expectGolden, probeHashes } from "../golden/golden";
import { requireLevel, spawnShipped, withoutWyrms } from "../unit/support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = {
  ...withoutWyrms(requireLevel(data, "level-01")),
  startingUnits: { player: [], enemy: [] },
};
const TICKS = 160;
const STOP_TICK = 20;
const SETTLED_TICK = STOP_TICK + 20;
const HOLD_TICK = 60;
const RELEASE_TICK = 100;
const HARVEST_TICK = 2;
const PLAYER = 0;
const COMPUTER = 1;
const SEATS = [
  { owner: PLAYER, x: 16, y: 78 },
  { owner: PLAYER, x: 16, y: 80 },
  { owner: COMPUTER, x: 80, y: 16 },
];

function ordersFor(
  ids: readonly number[],
  tick: number,
  type: "stop" | "holdPosition" | "harvest",
): LoggedCommand[] {
  return SEATS.map((seat, index) => {
    const unitIds = [ids[index]];
    const command =
      type === "harvest" ? { type, unitIds, x: seat.x, y: seat.y } : { type, unitIds };
    return { tick, player: seat.owner, command };
  });
}

function scenario(ids: readonly number[]): LoggedCommand[] {
  return [
    ...ordersFor(ids, HARVEST_TICK, "harvest"),
    ...ordersFor(ids, STOP_TICK, "stop"),
    ...ordersFor(ids, HOLD_TICK, "holdPosition"),
    ...ordersFor(ids, RELEASE_TICK, "harvest"),
  ];
}

interface Posture {
  x: number;
  y: number;
  order: number;
}

function postureOf(sim: Sim, ids: readonly number[]): Posture[] {
  const { x, y, order } = sim.world.store;
  return ids.map((id) => ({ x: x[id], y: y[id], order: order[id] }));
}

function play(): {
  sim: Sim;
  ids: number[];
  hashes: string[];
  held: Posture[];
  justHeld: Posture[];
} {
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 7 },
    level,
  );
  const ids = SEATS.map((seat) => spawnShipped(sim, defs, "harvester", seat));
  const commands = scenario(ids);
  const hashes: string[] = [];
  let justHeld: Posture[] = [];
  let held: Posture[] = [];
  for (let tick = 0; tick < TICKS; tick++) {
    for (const entry of commands.filter((candidate) => candidate.tick === tick)) {
      sim.submit(entry.command, entry.player);
    }
    sim.step();
    hashes.push(hashWorld(sim.world));
    if (tick === SETTLED_TICK) justHeld = postureOf(sim, ids);
    if (tick === RELEASE_TICK - 1) held = postureOf(sim, ids);
  }
  return { sim, ids, hashes, held, justHeld };
}

describe("a held harvester through stop, holdPosition and release", () => {
  const first = play();

  it("stays still and on Order.Hold from the stop until the release", () => {
    const { ids, held, justHeld } = first;
    expect(held).toEqual(justHeld);
    expect(held).toHaveLength(ids.length);
    expect(held.map((posture) => posture.order)).toEqual(ids.map(() => Order.Hold));
  });

  it("is held until the harvest order and works after it", () => {
    const { sim, ids } = first;
    expect(ids.map((id) => sim.world.store.state[id])).not.toContain(HarvestState.Idle);
    expect(ids.map((id) => sim.world.store.order[id])).not.toContain(Order.Hold);
  });

  it("replays to identical per-tick hashes", () => {
    expect(play().hashes).toEqual(first.hashes);
  });

  it("matches the pinned golden hashes", () => {
    const probes = [STOP_TICK + 1, HOLD_TICK + 1, RELEASE_TICK - 1, TICKS - 1];
    expectGolden("held-harvester.replay", probeHashes(first.hashes, probes));
  });
});
