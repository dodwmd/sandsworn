import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FireEffects } from "../../src/render/fireEffects";
import { mountFireView, playShots, shotOf } from "../../src/game/fireView";
import type { SnapshotMessage } from "../../src/game/protocol";

const engines: NullEngine[] = [];

afterEach(() => {
  engines.splice(0).forEach((engine) => {
    engine.dispose();
  });
});

function snapshotWith(events: SnapshotMessage["events"]): SnapshotMessage {
  return { type: "snapshot", events } as unknown as SnapshotMessage;
}

const FIRED = { type: "unitFired", id: 9, owner: 0, x: 1.5, y: 2.5, targetX: 5.5, targetY: 2.5 };

describe("shotOf", () => {
  it("reads both ends of a unitFired event", () => {
    expect(shotOf(FIRED)).toEqual({ fromX: 1.5, fromY: 2.5, toX: 5.5, toY: 2.5 });
  });

  it("ignores other events and malformed shots", () => {
    expect(shotOf({ type: "unitDied", id: 1 })).toBeUndefined();
    expect(shotOf({ ...FIRED, targetX: "5" })).toBeUndefined();
    expect(shotOf({ ...FIRED, y: Number.NaN })).toBeUndefined();
  });
});

describe("mountFireView", () => {
  function mounted(): { scene: Scene; deliver: (snapshot: SnapshotMessage) => void } {
    const engine = new NullEngine();
    engines.push(engine);
    const scene = new Scene(engine);
    const listeners: ((snapshot: SnapshotMessage) => void)[] = [];
    mountFireView(
      {
        onSnapshot: (next) => {
          listeners.push(next);
          return () => undefined;
        },
      },
      scene,
    );
    return {
      scene,
      deliver: (snapshot) => {
        for (const listener of listeners) listener(snapshot);
      },
    };
  }

  it("draws a tracer and an impact for a fired event and plays each tick once", () => {
    const { scene, deliver } = mounted();
    const tick = { ...snapshotWith([FIRED]), tick: 5 };
    deliver(tick);
    deliver(tick);
    deliver({ ...tick, tick: 4 });
    expect((scene.getMeshByName("tracers") as Mesh | null)?.thinInstanceCount).toBe(1);
    expect((scene.getMeshByName("impacts") as Mesh | null)?.thinInstanceCount).toBe(1);
  });
});

describe("playShots", () => {
  it("fires one effect per unitFired event in order", () => {
    const fired: number[] = [];
    const effects: FireEffects = {
      fire: (shot) => fired.push(shot.fromX),
      step: vi.fn(),
      dispose: vi.fn(),
    };
    const second = { ...FIRED, x: 8.5 };
    playShots(effects, snapshotWith([FIRED, { type: "unitDied", id: 2 }, second]));
    expect(fired).toEqual([1.5, 8.5]);
  });
});
