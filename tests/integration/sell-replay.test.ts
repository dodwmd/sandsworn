import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { LoggedCommand } from "../../src/sim/commands";
import { createDefLookup } from "../../src/sim/defs";
import { hashWorld } from "../../src/sim/hash";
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
const TICKS = 80;
const FIRST_SALE_TICK = 10;
const SECOND_SALE_TICK = 30;
const REPEAT_SALE_TICK = 31;

function play(): { sim: Sim; ids: number[]; hashes: string[]; events: SimEvent[] } {
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 7 },
    level,
  );
  const ids = ["power", "refinery"].map((id, index) =>
    spawnShipped(sim, defs, id, { owner: 0, x: 24 + index * 6, y: 70 }),
  );
  const commands: LoggedCommand[] = [
    { tick: FIRST_SALE_TICK, player: 0, command: { type: "sell", structureId: ids[0] } },
    { tick: SECOND_SALE_TICK, player: 0, command: { type: "sell", structureId: ids[1] } },
    { tick: REPEAT_SALE_TICK, player: 0, command: { type: "sell", structureId: ids[1] } },
  ];
  const hashes: string[] = [];
  const events: SimEvent[] = [];
  for (let tick = 0; tick < TICKS; tick++) {
    for (const entry of commands.filter((candidate) => candidate.tick === tick)) {
      sim.submit(entry.command, entry.player);
    }
    events.push(...sim.step());
    hashes.push(hashWorld(sim.world));
  }
  return { sim, ids, hashes, events };
}

describe("selling structures in a replay", () => {
  const first = play();

  it("removes each sold structure, reports each sale once and refuses the repeat", () => {
    const { sim, ids, events } = first;
    expect(ids.map((id) => sim.world.store.isAlive(id))).toEqual([false, false]);
    expect(events.filter((event) => event.type === "structureSold").map((e) => e.id)).toEqual(ids);
    expect(events.filter((event) => event.type === "commandRejected")).toEqual([
      { type: "commandRejected", reason: "unknownUnit", player: 0 },
    ]);
  });

  it("replays to identical per-tick hashes", () => {
    expect(play().hashes).toEqual(first.hashes);
  });

  it("matches the pinned golden hashes", () => {
    const probes = [FIRST_SALE_TICK - 1, FIRST_SALE_TICK, SECOND_SALE_TICK, TICKS - 1];
    expectGolden("sell.replay", probeHashes(first.hashes, probes));
  });
});
