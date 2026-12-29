// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadGameData } from "../../src/data/loader";
import { frameOnCell } from "../../src/render/cameraMath";
import { EntityKind } from "../../src/sim/defs";
import { createBattleHost } from "../../src/game/battleHost";
import { rawGameContent } from "../../src/data/content";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { defIndexOf } from "./support/defIndex";
import { translationOf } from "./support/entityLayerHarness";
import { EMPTY_HUD, snapshotOfRows } from "./support/snapshotFixtures";
import { stubCanvasContext } from "./support/controlsHooks";
import { engineHarness } from "./support/engineHarness";
import { transportFactory } from "./support/fakeWorkerTransport";

const data = loadGameData(rawGameContent);
const harness = engineHarness();

function hostWith(
  onError = vi.fn(),
  root = document.createElement("div"),
  onOutcome = vi.fn(),
): {
  host: ReturnType<typeof createBattleHost>;
  workers: ReturnType<typeof transportFactory>;
  onError: typeof onError;
} {
  const workers = transportFactory();
  const host = createBattleHost({
    engine: harness.engine,
    canvas: document.createElement("canvas"),
    root,
    data,
    createTransport: () => workers.create(),
    onError,
    onOutcome,
  });
  return { host, workers, onError };
}

beforeEach(stubCanvasContext);

afterEach(() => {
  harness.engine.dispose();
});

describe("createBattleHost", () => {
  it("mounts the hud in the ui root for the battle and removes it on end", () => {
    const root = document.createElement("div");
    const { host } = hostWith(vi.fn(), root);
    host.start("level-01", "meridian");
    expect(root.querySelectorAll(".ui-hud")).toHaveLength(1);
    host.end();
    expect(root.querySelectorAll(".ui-hud")).toHaveLength(0);
  });

  it("mounts a speed control that pauses and speeds up the sim worker, and removes it on end", () => {
    const root = document.createElement("div");
    const { host, workers } = hostWith(vi.fn(), root);
    host.start("level-01", "meridian");
    const [transport] = workers.created;
    const speed = (label: string): HTMLButtonElement | undefined =>
      [...root.querySelectorAll<HTMLButtonElement>(".ui-speed button")].find(
        (b) => b.textContent === label,
      );
    speed("Pause")?.click();
    expect(transport.posted.at(-1)).toEqual({ type: "control", action: "pause" });
    speed("2x")?.click();
    expect(transport.posted.at(-1)).toEqual({ type: "control", action: "speed", value: 2 });
    host.end();
    expect(root.querySelectorAll(".ui-speed")).toHaveLength(0);
  });

  it("leaves no hud behind when the worker cannot be initialised", () => {
    const root = document.createElement("div");
    const { host, workers } = hostWith(vi.fn(), root);
    const create = workers.create;
    workers.create = () => {
      const transport = create();
      transport.postMessage = () => {
        throw new Error("no worker");
      };
      return transport;
    };
    expect(() => {
      host.start("level-01", "meridian");
    }).toThrow("no worker");
    expect(root.children).toHaveLength(0);
  });

  it("lets the player queue a unit from a producer the sim reports, sending it to the worker", () => {
    const root = document.createElement("div");
    const { host, workers } = hostWith(vi.fn(), root);
    host.start("level-01", "meridian");
    const barracks = {
      id: 5,
      x: 4,
      y: 4,
      owner: 0,
      kind: EntityKind.structure,
      def: defIndexOf(data, "barracks"),
    };
    const [transport] = workers.created;
    transport.deliver({
      ...snapshotOfRows(1, [barracks]),
      hud: { ...EMPTY_HUD, supplies: 1000 },
    });
    const button = [...root.querySelectorAll("button")].find((b) =>
      b.textContent.startsWith("Rifle Squad"),
    );
    expect(button?.disabled).toBe(false);
    button?.click();
    expect(transport.posted.at(-1)).toEqual({
      type: "commands",
      cmds: [{ type: "queueUnit", player: 0, producerId: 5, unitId: "infantry" }],
    });
  });

  it("replaces the running battle and its worker when another starts", () => {
    const { host, workers } = hostWith();
    host.start("level-01", "meridian");
    host.start("level-01", "meridian");
    expect(harness.engine.scenes).toHaveLength(1);
    expect(harness.stopLoop).toHaveBeenCalledTimes(1);
    expect(workers.created.map((w) => w.closed)).toEqual([1, 0]);
  });

  it("ends the battle, closes the worker and tolerates ending twice", () => {
    const { host, workers } = hostWith();
    host.start("level-01", "meridian");
    host.end();
    host.end();
    expect(harness.engine.scenes).toHaveLength(0);
    expect(harness.stopLoop).toHaveBeenCalledTimes(1);
    expect(workers.created[0].closed).toBe(1);
  });

  it("reports the local player's victory once and ignores the other side", () => {
    const onOutcome = vi.fn();
    const { host, workers } = hostWith(vi.fn(), document.createElement("div"), onOutcome);
    host.start("level-01", "meridian");
    const base = snapshotOfRows(1, []);
    workers.created[0].deliver({ ...base, events: [{ type: "defeat", player: 1 }] });
    expect(onOutcome).not.toHaveBeenCalled();
    workers.created[0].deliver({ ...base, tick: 2, events: [{ type: "victory", player: 0 }] });
    workers.created[0].deliver({ ...base, tick: 3, events: [{ type: "victory", player: 0 }] });
    expect(onOutcome).toHaveBeenCalledExactlyOnceWith("victory");
  });

  it("stops watching for an outcome once the battle ends", () => {
    const onOutcome = vi.fn();
    const { host, workers } = hostWith(vi.fn(), document.createElement("div"), onOutcome);
    host.start("level-01", "meridian");
    host.end();
    workers.created[0].deliver({
      ...snapshotOfRows(1, []),
      events: [{ type: "defeat", player: 0 }],
    });
    expect(onOutcome).not.toHaveBeenCalled();
  });

  it("opens the camera on the level's player start", () => {
    const { host } = hostWith();
    host.start("level-01", "meridian");
    const camera = harness.engine.scenes[0].activeCamera;
    const start = data.levels.get("level-01")?.playerStart;
    if (!(camera instanceof ArcRotateCamera) || !start) throw new Error("no camera or start");
    const level = data.levels.get("level-01");
    if (!level || !("width" in level.map)) throw new Error("no level map");
    const framed = frameOnCell({ width: level.map.width, height: level.map.height }, start);
    expect([camera.target.x, camera.target.z]).toEqual([framed.targetX, framed.targetZ]);
  });

  it("rejects an unknown level without a scene or a worker", () => {
    const { host, workers } = hostWith();
    expect(() => {
      host.start("missing", "meridian");
    }).toThrow(/unknown level missing/);
    expect(harness.engine.scenes).toHaveLength(0);
    expect(workers.created).toHaveLength(0);
  });

  it("initialises the worker with the chosen house and the other house of the real roster", () => {
    const { host, workers } = hostWith();
    host.start("level-01", "meridian");
    expect(workers.created[0].posted).toEqual([
      { type: "init", level: "level-01", factions: ["meridian", "tessarine"], seed: 1 },
    ]);
  });

  it("gives the enemy the house the player did not choose", () => {
    const { host, workers } = hostWith();
    host.start("level-01", "tessarine");
    expect(workers.created[0].posted).toEqual([
      { type: "init", level: "level-01", factions: ["tessarine", "meridian"], seed: 1 },
    ]);
  });

  it("never sends the opposite marker to the worker", () => {
    const { host, workers } = hostWith();
    host.start("level-01", "meridian");
    expect(JSON.stringify(workers.created[0].posted)).not.toContain("opposite");
  });

  it("rejects a house outside the roster before creating a worker", () => {
    const { host, workers } = hostWith();
    expect(() => {
      host.start("level-01", "nobody");
    }).toThrow("not in the roster");
    expect(workers.created).toHaveLength(0);
  });

  it("draws a delivered yard def at its real footprint through the host", () => {
    const { host, workers } = hostWith();
    host.start("level-01", "meridian");
    const yard = defIndexOf(data, "yard");
    workers.created[0].deliver(
      snapshotOfRows(1, [{ id: 1, x: 14, y: 80, def: yard, kind: EntityKind.structure }]),
    );
    harness.frame();
    const drawn = harness.engine.scenes[0].getMeshByName("entity-yard-3x3");
    if (!(drawn instanceof Mesh)) throw new Error("no yard batch");
    expect(translationOf(drawn, 0)).toEqual([15.5, 0, 81.5]);
  });

  it("reports a worker error through onError and stops delivering", () => {
    const { host, workers, onError } = hostWith();
    host.start("level-01", "meridian");
    workers.created[0].deliver({ type: "error", message: "step failed" });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toEqual(new Error("step failed"));
    host.end();
    workers.created[0].deliver({ type: "error", message: "late" });
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("closes the worker and the scene when the view cannot start", () => {
    harness.runLoop.mockImplementationOnce(() => {
      throw new Error("loop failed");
    });
    const { host, workers } = hostWith();
    expect(() => {
      host.start("level-01", "meridian");
    }).toThrow("loop failed");
    expect(workers.created[0].closed).toBe(1);
    expect(harness.engine.scenes).toHaveLength(0);
  });

  it("rejects a house the data does not know and closes the worker", () => {
    const level = data.levels.get("level-01");
    if (!level) throw new Error("level-01 missing from shipped data");
    const fixedEnemy = { ...level, enemy: { ...level.enemy, faction: "tessarine" } };
    const workers = transportFactory();
    const host = createBattleHost({
      engine: harness.engine,
      canvas: document.createElement("canvas"),
      root: document.createElement("div"),
      data: { ...data, levels: new Map([["level-01", fixedEnemy]]) },
      createTransport: () => workers.create(),
      onError: vi.fn(),
      onOutcome: vi.fn(),
    });
    expect(() => {
      host.start("level-01", "no-such-house");
    }).toThrow("unknown faction no-such-house");
    expect(workers.created[0].closed).toBe(1);
  });

  it("closes the worker when init cannot be sent", () => {
    const workers = transportFactory();
    const host = createBattleHost({
      engine: harness.engine,
      canvas: document.createElement("canvas"),
      root: document.createElement("div"),
      data,
      createTransport: () => {
        const transport = workers.create();
        transport.postMessage = () => {
          throw new Error("post failed");
        };
        return transport;
      },
      onError: vi.fn(),
      onOutcome: vi.fn(),
    });
    expect(() => {
      host.start("level-01", "meridian");
    }).toThrow("post failed");
    expect(workers.created[0].closed).toBe(1);
    expect(harness.engine.scenes).toHaveLength(0);
  });
});
