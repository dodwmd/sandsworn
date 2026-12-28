import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { SnapshotMessage } from "../../src/game/protocol";
import { VISIBLE } from "../../src/shared/fogState";
import { createDefLookup } from "../../src/sim/defs";
import { hashWorld } from "../../src/sim/hash";
import type { Sim } from "../../src/sim/tick";
import type { SimEvent } from "../../src/sim/world";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { createSimFromInit } from "../../src/worker/simFactory";
import { spawnShipped } from "./support/shippedData";

const defs = createDefLookup(loadGameData(rawGameContent));
const PLAYERS = [0, 1];
const TICKS = 300;
const SEED = 42;
const HOME = { x: 15, y: 82 };
const FAR_SAND = { x: 60, y: 8 };

interface Tick {
  readonly raw: readonly SimEvent[];
  readonly received: readonly SnapshotMessage[];
  readonly unitOwners: ReadonlyMap<number, number>;
}

function newGame(): Sim {
  return createSimFromInit({
    type: "init",
    level: "level-01",
    factions: ["meridian", "tessarine"],
    seed: SEED,
  });
}

function stagedGame(): Sim {
  const sim = newGame();
  const barracks = spawnShipped(sim, defs, "barracks", { owner: 0, ...HOME });
  sim.submit({ type: "queueUnit", player: 0, producerId: barracks, unitId: "infantry" }, 0);
  sim.submit({ type: "queueStructure", player: 0, structureId: "power" }, 0);
  return sim;
}

function play(sim: Sim, ticks: number, withSnapshots: boolean): Tick[] {
  const run: Tick[] = [];
  for (let tick = 0; tick < ticks; tick++) {
    const raw = sim.step();
    const { store } = sim.world;
    const unitOwners = new Map([...store.alive()].map((id) => [id, store.owner[id]] as const));
    const received = withSnapshots
      ? PLAYERS.map((player) => buildSnapshot(sim, raw, player).message)
      : [];
    run.push({ raw, received, unitOwners });
  }
  return run;
}

function rawOf(run: readonly Tick[], type: SimEvent["type"]): SimEvent[] {
  return run.flatMap((entry) => entry.raw.filter((event) => event.type === type));
}

function deliveredTo(run: readonly Tick[], player: number, type: string): unknown[] {
  return run.flatMap((entry) =>
    entry.received[player].events.filter((event) => event.type === type),
  );
}

describe("snapshot events from a real game", () => {
  const sim = stagedGame();
  const run = play(sim, TICKS, true);

  it("sends a structure ready event only to the player whose queue finished it", () => {
    const raw = rawOf(run, "structureReady");
    expect(raw.length).toBeGreaterThan(0);
    for (const player of PLAYERS) {
      const own = raw.filter((event) => "player" in event && event.player === player);
      expect(deliveredTo(run, player, "structureReady")).toEqual(own);
    }
  });

  it("sends a produced unit's ready event to its owner", () => {
    const raw = rawOf(run, "buildComplete").filter((event) => "id" in event);
    expect(raw.length).toBeGreaterThan(0);
    const delivered = deliveredTo(run, 0, "buildComplete");
    const ownerOf = (event: SimEvent, entry: Tick): number | undefined =>
      "id" in event ? entry.unitOwners.get(event.id) : undefined;
    const own = run.flatMap((entry) =>
      entry.raw.filter((event) => event.type === "buildComplete" && ownerOf(event, entry) === 0),
    );
    expect(own.length).toBeGreaterThan(0);
    expect(delivered).toEqual(expect.arrayContaining(own));
  });

  it("builds the same world with and without snapshots", () => {
    const watched = stagedGame();
    const unwatched = stagedGame();
    play(watched, 60, true);
    play(unwatched, 60, false);
    expect(hashWorld(watched.world)).toBe(hashWorld(unwatched.world));
  });
});

function isVisibleTo(message: SnapshotMessage, width: number, x: number, y: number): boolean {
  return message.vis[y * width + x] === VISIBLE;
}

function hiddenDevourScene(): Sim {
  const sim = newGame();
  const { x, y } = FAR_SAND;
  spawnShipped(sim, defs, "sandwyrm", { owner: -1, x, y });
  spawnShipped(sim, defs, "infantry", { owner: 1, x: x + 1, y });
  return sim;
}

describe("deaths and warnings from a real game", () => {
  it("withholds a devour of a hidden enemy unit and still tells the enemy", () => {
    const sim = hiddenDevourScene();
    const width = sim.world.grid.width;
    const run = play(sim, 40, true);
    const devoured = rawOf(run, "unitDevoured");
    expect(devoured.length).toBeGreaterThan(0);
    for (const event of devoured) {
      if (event.type !== "unitDevoured") continue;
      const seenByPlayer = run.some((entry) =>
        isVisibleTo(entry.received[0], width, event.x, event.y),
      );
      expect(seenByPlayer).toBe(false);
    }
    expect(deliveredTo(run, 0, "unitDevoured")).toEqual([]);
    expect(deliveredTo(run, 1, "unitDevoured")).toEqual(devoured);
  });

  it("warns of a hunting wyrm without its tile while it is out of sight", () => {
    const sim = newGame();
    const { x, y } = FAR_SAND;
    const wyrm = spawnShipped(sim, defs, "sandwyrm", { owner: -1, x, y });
    const asset = spawnShipped(sim, defs, "infantry", { owner: 0, x: x + 10, y });
    sim.world.vibration.emit(x + 14, y, 200);
    const run = play(sim, 5, true);
    const raw = rawOf(run, "wyrmWarning");
    expect(raw).toHaveLength(1);
    expect(sim.world.store.isAlive(wyrm)).toBe(true);
    expect(deliveredTo(run, 0, "wyrmWarning")).toEqual([
      { type: "wyrmWarning", assetId: asset, owner: 0 },
    ]);
  });
});
