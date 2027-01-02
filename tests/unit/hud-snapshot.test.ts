import { describe, expect, it } from "vitest";
import { NO_LEGS } from "./support/legRows";
import type { HudQueueEntry } from "../../src/game/protocol";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { despawnEntity } from "../../src/sim/world";
import { SimHost } from "../../src/worker/host";
import {
  addSlab,
  addStructure,
  DEFS,
  queueStructure,
  queueUnit,
  stepAll,
  withWorks,
  withYard,
} from "./support/productionFixture";
import { recordingPort } from "./support/workerFixtures";

const handleOf = ({
  id,
  producer,
  kind,
  def,
  ready,
}: HudQueueEntry): Omit<HudQueueEntry, "progress"> => ({
  id,
  producer,
  kind,
  def,
  ready,
});

describe("snapshot hud", () => {
  it("carries the viewer's supplies and power", () => {
    const { sim } = withWorks();
    stepAll(sim, 1);
    const { hud } = buildSnapshot(sim, [], 0).message;
    expect(hud.supplies).toBe(1000);
    expect(hud.powerProduced).toBe(50);
    expect(hud.powerUsed).toBe(30);
    expect(hud.queue).toEqual([]);
  });

  it("shows supplies falling once a structure is queued and building", () => {
    const sim = withYard();
    queueStructure(sim, "plant");
    const { hud } = buildSnapshot(sim, [], 0).message;
    expect(hud.supplies).toBeLessThan(1000);
    expect(hud.queue).toHaveLength(1);
  });

  it("lists a building structure with fractional progress", () => {
    const sim = withYard();
    queueStructure(sim, "plant");
    stepAll(sim, 4);
    const [entry] = buildSnapshot(sim, [], 0).message.hud.queue;
    expect(entry).toMatchObject({
      kind: "structure",
      producer: -1,
      def: DEFS.structure("plant")?.index,
      ready: false,
    });
    expect(entry.progress).toBeGreaterThan(0);
    expect(entry.progress).toBeLessThan(1);
  });

  it("flags a finished structure as ready to place with full progress", () => {
    const sim = withYard();
    addSlab(sim, { x: 8, y: 8, w: 4, h: 4 });
    queueStructure(sim, "plant");
    stepAll(sim, 15);
    const [entry] = buildSnapshot(sim, [], 0).message.hud.queue;
    expect(entry).toMatchObject({ kind: "structure", ready: true, progress: 1 });
  });

  it("lists unit items with their producer", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "hauler");
    const [entry] = buildSnapshot(sim, [], 0).message.hud.queue;
    expect(entry).toMatchObject({
      kind: "unit",
      producer: works,
      def: DEFS.unit("hauler")?.index,
    });
  });

  it("reports full progress for an item with no build time", () => {
    const sim = withYard();
    queueStructure(sim, "yard");
    const [entry] = buildSnapshot(sim, [], 0).message.hud.queue;
    expect(entry.progress).toBe(1);
  });

  it("omits items whose producer has died before the sweep refunds them", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "hauler");
    despawnEntity(sim.world, works);
    expect(buildSnapshot(sim, [], 0).message.hud.queue).toEqual([]);
  });

  it("never leaks the opponent's supplies, power or queue", () => {
    const sim = withYard();
    addStructure(sim, "yard", 1, [18, 18]);
    queueStructure(sim, "plant", 1);
    sim.world.players[1].supplies = 777;
    const mine = buildSnapshot(sim, [], 0).message.hud;
    expect(mine.supplies).toBe(1000);
    expect(mine.queue).toEqual([]);
    const theirs = buildSnapshot(sim, [], 1).message.hud;
    expect(theirs.queue).toHaveLength(1);
    expect(theirs.supplies).toBe(777);
  });

  it("reports zeros for an unknown viewer", () => {
    const { hud } = buildSnapshot(withYard(), [], 9).message;
    expect(hud).toEqual({
      supplies: 0,
      committed: 0,
      powerProduced: 0,
      powerUsed: 0,
      queue: [],
      rallies: [],
      repairs: [],
      queuedLegs: NO_LEGS,
    });
  });

  it("lists every live item of the viewer in queue order with exact handles", () => {
    const { sim, works } = withWorks();
    const second = addStructure(sim, "works", 0, [14, 2]);
    addStructure(sim, "yard", 1, [18, 18]);
    queueStructure(sim, "plant");
    queueStructure(sim, "plant", 1);
    queueStructure(sim, "works");
    queueUnit(sim, works, "hauler");
    queueUnit(sim, second, "grunt");
    const { queue } = buildSnapshot(sim, [], 0).message.hud;
    const plant = DEFS.structure("plant")?.index;
    const factory = DEFS.structure("works")?.index;
    expect(queue.map(handleOf)).toEqual([
      { id: 0, producer: -1, kind: "structure", def: plant, ready: false },
      { id: 2, producer: -1, kind: "structure", def: factory, ready: false },
      { id: 3, producer: works, kind: "unit", def: DEFS.unit("hauler")?.index, ready: false },
      { id: 4, producer: second, kind: "unit", def: DEFS.unit("grunt")?.index, ready: false },
    ]);
    expect(queue[1].progress).toBe(0);
  });

  it("reports full progress for a waiting item with no build time", () => {
    const sim = withYard();
    sim.submit({ type: "queueStructure", player: 0, structureId: "yard" }, 0);
    sim.submit({ type: "queueStructure", player: 0, structureId: "yard" }, 0);
    sim.step();
    const waiting = buildSnapshot(sim, [], 0).message.hud.queue.filter((entry) => !entry.ready);
    expect(waiting).toHaveLength(1);
    expect(waiting[0].progress).toBe(1);
  });

  it("reports the supplies still owed to the viewer's queued items", () => {
    const sim = withYard();
    addStructure(sim, "yard", 1, [18, 18]);
    queueStructure(sim, "plant");
    queueStructure(sim, "plant");
    queueStructure(sim, "plant", 1);
    const { hud } = buildSnapshot(sim, [], 0).message;
    expect(hud.supplies).toBe(970);
    expect(hud.committed).toBe(170);
    expect(buildSnapshot(sim, [], 1).message.hud.committed).toBe(95);
  });

  it("posts the hud from the host for player 0 without extra transferred buffers", () => {
    const port = recordingPort();
    const host = new SimHost(port, () => withYard());
    host.handle({ type: "init", level: "x", factions: ["red", "blue"], seed: 1 });
    host.step();
    host.publish();
    expect(port.snapshots()[0]?.hud.supplies).toBe(1000);
    expect(port.posted[0]?.transfer).toHaveLength(17);
  });
});
