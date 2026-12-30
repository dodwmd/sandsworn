import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FireEffects, Shot } from "../../src/render/fireEffects";
import { IMPACT_SECONDS } from "../../src/render/fireLook";
import { mountFireView, playShots, shotOf } from "../../src/game/fireView";
import type { SnapshotMessage } from "../../src/game/protocol";
import { LOCAL_PLAYER } from "../../src/shared/localPlayer";

const engines: NullEngine[] = [];

afterEach(() => {
  engines.splice(0).forEach((engine) => {
    engine.dispose();
  });
});

function snapshotWith(events: SnapshotMessage["events"]): SnapshotMessage {
  return { type: "snapshot", events } as unknown as SnapshotMessage;
}

const HOSTILE = LOCAL_PLAYER + 1;
const FIRED = {
  type: "unitFired",
  id: 9,
  owner: LOCAL_PLAYER,
  x: 1.5,
  y: 2.5,
  targetX: 5.5,
  targetY: 3.5,
};

describe("shotOf", () => {
  it("reads both ends of a whole shot and marks the local seat's own", () => {
    expect(shotOf(FIRED)).toEqual({ own: true, from: { x: 1.5, y: 2.5 }, to: { x: 5.5, y: 3.5 } });
  });

  it("marks another seat's shot as hostile", () => {
    expect(shotOf({ ...FIRED, owner: HOSTILE })?.own).toBe(false);
  });

  it("reads a muzzle-only shot", () => {
    const { targetX, targetY, ...muzzle } = FIRED;
    expect([targetX, targetY]).toEqual([5.5, 3.5]);
    expect(shotOf(muzzle)).toEqual({ own: true, from: { x: 1.5, y: 2.5 } });
  });

  it("reads an impact-only shot", () => {
    const { id, x, y, ...impact } = { ...FIRED, owner: HOSTILE };
    expect([id, x, y]).toEqual([9, 1.5, 2.5]);
    expect(shotOf(impact)).toEqual({ own: false, to: { x: 5.5, y: 3.5 } });
  });

  it("ignores other events and shots with no end", () => {
    expect(shotOf({ type: "unitDied", id: 1 })).toBeUndefined();
    expect(shotOf({ type: "unitFired", id: 1, owner: HOSTILE })).toBeUndefined();
  });

  it.each(["x", "y", "targetX", "targetY"])("rejects a shot whose %s is malformed", (field) => {
    expect(shotOf({ ...FIRED, [field]: "5" })).toBeUndefined();
    expect(shotOf({ ...FIRED, [field]: Number.NaN })).toBeUndefined();
  });

  it.each(["x", "y", "targetX", "targetY"])(
    "rejects a shot with %s missing but its pair present",
    (field) => {
      expect(shotOf({ ...FIRED, [field]: undefined })).toBeUndefined();
    },
  );

  it("rejects a shot whose owner is not a number", () => {
    expect(shotOf({ ...FIRED, owner: "0" })).toBeUndefined();
  });
});

describe("mountFireView", () => {
  function mounted(): {
    scene: Scene;
    deliver: (snapshot: SnapshotMessage) => void;
    step: (seconds: number) => void;
  } {
    const engine = new NullEngine();
    engines.push(engine);
    const scene = new Scene(engine);
    const listeners: ((snapshot: SnapshotMessage) => void)[] = [];
    const view = mountFireView(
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
      step: (seconds) => {
        view.step(seconds);
      },
      deliver: (snapshot) => {
        for (const listener of listeners) listener(snapshot);
      },
    };
  }

  const count = (scene: Scene, name: string): number | undefined =>
    (scene.getMeshByName(name) as Mesh | null)?.thinInstanceCount;

  it("draws a fired event on the next step and plays each tick once", () => {
    const { scene, deliver, step } = mounted();
    const tick = { ...snapshotWith([FIRED]), tick: 5 };
    deliver(tick);
    deliver(tick);
    deliver({ ...tick, tick: 4 });
    step(0);
    expect(count(scene, "tracers-own")).toBe(1);
    expect(count(scene, "impacts")).toBe(1);
  });

  it("ages the effects away as steps pass", () => {
    const { scene, deliver, step } = mounted();
    deliver({ ...snapshotWith([FIRED]), tick: 5 });
    step(0);
    for (let frame = 0; frame < IMPACT_SECONDS * 100; frame++) step(0.05);
    expect(count(scene, "tracers-own")).toBe(0);
    expect(count(scene, "impacts")).toBe(0);
  });
});

describe("playShots", () => {
  it("fires one effect per unitFired event in order", () => {
    const fired: Shot[] = [];
    const effects: FireEffects = {
      fire: (shot) => fired.push(shot),
      step: vi.fn(),
      dispose: vi.fn(),
    };
    const second = { ...FIRED, x: 8.5 };
    playShots(effects, snapshotWith([FIRED, { type: "unitDied", id: 2 }, second]));
    expect(fired.map((shot) => shot.from?.x)).toEqual([1.5, 8.5]);
  });
});
