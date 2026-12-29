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

  it("sends a produced unit's ready event to the players who own or see the unit", () => {
    expect(rawOf(run, "buildComplete").length).toBeGreaterThan(0);
    for (const player of PLAYERS) {
      const expected = run.flatMap((entry) =>
        entry.raw.filter(
          (event) =>
            event.type === "buildComplete" &&
            (entry.unitOwners.get(event.id) === player ||
              entry.received[player].entities.id.includes(event.id)),
        ),
      );
      expect(deliveredTo(run, player, "buildComplete")).toEqual(expected);
    }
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

const SIGHT_INFANTRY = 5;
const WATCH_POST = { x: 65, y: 8 };

function trooper(sim: Sim, at: { owner: number; x: number; y: number }, hp: number): number {
  const id = spawnShipped(sim, defs, "infantry", at);
  sim.world.store.hp[id] = hp;
  return id;
}

describe("kills and structures seen from a real game", () => {
  it("delivers a plain kill to both seats with the tile it happened on", () => {
    const sim = newGame();
    trooper(sim, { owner: 0, ...WATCH_POST }, 80);
    const victim = trooper(sim, { owner: 1, x: WATCH_POST.x + 2, y: WATCH_POST.y - 1 }, 1);
    const run = play(sim, 3, true);
    const killed = {
      type: "unitDied",
      id: victim,
      owner: 1,
      x: WATCH_POST.x + 2,
      y: WATCH_POST.y - 1,
    };
    for (const player of PLAYERS) expect(deliveredTo(run, player, "unitDied")).toEqual([killed]);
  });

  it("tells the seeing player of a structure death seen only through a non-anchor tile", () => {
    const sim = newGame();
    trooper(sim, { owner: 0, ...WATCH_POST }, 80);
    const anchor = { x: WATCH_POST.x - SIGHT_INFANTRY - 1, y: WATCH_POST.y };
    const refinery = spawnShipped(sim, defs, "refinery", { owner: 1, ...anchor });
    sim.world.store.hp[refinery] = 1;
    const run = play(sim, 3, true);
    const destroyed = { type: "structureDestroyed", id: refinery, owner: 1, ...anchor, w: 3, h: 2 };
    const seen = (dx: number): boolean =>
      isVisibleTo(run[0].received[0], sim.world.grid.width, anchor.x + dx, anchor.y);
    expect([seen(0), seen(1), seen(2)]).toEqual([false, true, true]);
    expect(rawOf(run, "structureDestroyed")).toEqual([destroyed]);
    expect(deliveredTo(run, 0, "structureDestroyed")).toEqual([destroyed]);
  });

  it("delivers a lift and a drop to the owner only while the pair is out of the enemy's sight", () => {
    const sim = newGame();
    const lifter = spawnShipped(sim, defs, "lifter", { owner: 0, ...FAR_SAND });
    const tank = spawnShipped(sim, defs, "medium-tank", { owner: 0, ...FAR_SAND });
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    const lifted = play(sim, 20, true);
    sim.submit({ type: "liftDrop", lifterId: lifter, x: FAR_SAND.x + 3, y: FAR_SAND.y + 2 }, 0);
    const dropped = play(sim, 40, true);
    const run = [...lifted, ...dropped];
    expect(rawOf(run, "unitLifted")).toHaveLength(1);
    expect(rawOf(run, "unitDropped")).toHaveLength(1);
    for (const type of ["unitLifted", "unitDropped"] as const) {
      expect(deliveredTo(run, 0, type)).toEqual(rawOf(run, type));
      expect(deliveredTo(run, 1, type)).toEqual([]);
    }
  });
});
