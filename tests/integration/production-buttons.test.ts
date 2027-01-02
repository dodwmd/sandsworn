// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { mountBattleHud } from "../../src/game/battleHud";
import type { HudRecord, SnapshotMessage } from "../../src/game/protocol";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { fromInt, toInt } from "../../src/sim/fixed";
import { installGameSystems } from "../../src/sim/gameSystems";
import { Sim } from "../../src/sim/tick";
import { PlacementMode } from "../../src/ui/placement";
import { SelectionStore } from "../../src/ui/selectionStore";
import { createWorld, spawnEntity } from "../../src/sim/world";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { requireFaction, requireLevel } from "../unit/support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const TICK_LIMIT = 600;
const BARRACKS_AT = { x: 8, y: 8 };

function buildSim(): { sim: Sim; barracksId: number } {
  const players = ["meridian", "tessarine"].map((factionId, id) => ({
    id,
    factionId,
    supplies: 1000,
    powerProduced: 0,
    powerUsed: 0,
    isAI: id === 1,
  }));
  const sim = new Sim(createWorld({ width: 24, height: 24, seed: 1, players }));
  installGameSystems(sim, data, requireLevel(data, "level-01"));
  const barracks = defs.structure("barracks");
  if (!barracks) throw new Error("barracks missing from shipped data");
  const barracksId = spawnEntity(sim.world, {
    def: barracks.index,
    kind: EntityKind.structure,
    owner: 0,
    hp: barracks.def.hp,
    x: fromInt(BARRACKS_AT.x),
    y: fromInt(BARRACKS_AT.y),
  });
  return { sim, barracksId };
}

function subscribe<T>(listeners: T[], listener: T): () => void {
  listeners.push(listener);
  return () => undefined;
}

function mountOn(sim: Sim, barracksId: number): { root: HTMLElement; feed: () => void } {
  const selection = new SelectionStore();
  selection.setStructure(barracksId);
  const root = document.createElement("div");
  const listeners: ((snapshot: SnapshotMessage) => void)[] = [];
  const hudListeners: ((hud: HudRecord) => void)[] = [];
  mountBattleHud(
    root,
    {
      hud: undefined,
      onHud: (listener) => subscribe(hudListeners, listener),
      onSnapshot: (listener) => subscribe(listeners, listener),
    },
    {
      defs,
      faction: requireFaction(data, "meridian"),
      queueLimit: 5,
      slabCost: 20,
      sellRefundPercent: 50,
      repairCostPercent: 25,
      repairHpPerSecond: 20,
      placement: new PlacementMode(0),
      selection,
      unitDefOf: () => undefined,
      submit: (commands) => {
        for (const command of commands) sim.submit(command, 0);
      },
    },
  );
  const feed = (): void => {
    const { message } = buildSnapshot(sim, [], 0);
    listeners.forEach((listener) => {
      listener(message);
    });
    hudListeners.forEach((listener) => {
      listener(message.hud);
    });
  };
  return { root, feed };
}

function trained(sim: Sim): number | undefined {
  const index = defs.unit("infantry")?.index;
  return [...sim.world.store.alive()].find(
    (id) => sim.world.store.kind[id] === EntityKind.unit && sim.world.store.def[id] === index,
  );
}

describe("unit production buttons against the sim", () => {
  it("queues a unit from the button and it spawns next to the producing structure", () => {
    const { sim, barracksId } = buildSim();
    const { root, feed } = mountOn(sim, barracksId);
    feed();
    const button = [...root.querySelectorAll("button")].find((b) =>
      b.textContent.startsWith("Rifle Squad"),
    );
    button?.click();
    let spawned: number | undefined;
    for (let tick = 0; tick < TICK_LIMIT && spawned === undefined; tick++) {
      sim.step();
      spawned = trained(sim);
    }
    expect(spawned).toBeDefined();
    const { store } = sim.world;
    const at = { x: toInt(store.x[spawned ?? 0]), y: toInt(store.y[spawned ?? 0]) };
    expect(
      Math.max(Math.abs(at.x - BARRACKS_AT.x), Math.abs(at.y - BARRACKS_AT.y)),
    ).toBeLessThanOrEqual(3);
    feed();
    expect(button?.textContent).not.toContain("x1");
  });

  it("refunds a cancelled item's spend and empties the queue readout", () => {
    const { sim, barracksId } = buildSim();
    const { root, feed } = mountOn(sim, barracksId);
    feed();
    [...root.querySelectorAll("button")]
      .find((b) => b.textContent.startsWith("Rifle Squad"))
      ?.click();
    for (let tick = 0; tick < 5; tick++) sim.step();
    feed();
    root.querySelector<HTMLButtonElement>(".ui-structure-queue button")?.click();
    sim.step();
    expect(sim.world.production.items).toHaveLength(0);
    expect(sim.world.players[0].supplies).toBe(1000);
  });
});
