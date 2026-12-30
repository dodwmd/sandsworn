import type { Scene } from "@babylonjs/core/scene";
import { createFireEffects, type FireEffects, type Shot } from "../render/fireEffects";
import type { SnapshotMessage } from "./protocol";
import type { SnapshotSource } from "./snapshotFeed";

export interface FireView {
  step(deltaSeconds: number): void;
  dispose(): void;
}

function isCoordinate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function shotOf(event: SnapshotMessage["events"][number]): Shot | undefined {
  if (event.type !== "unitFired") return undefined;
  const { x, y, targetX, targetY } = event;
  const complete =
    isCoordinate(x) && isCoordinate(y) && isCoordinate(targetX) && isCoordinate(targetY);
  return complete ? { fromX: x, fromY: y, toX: targetX, toY: targetY } : undefined;
}

export function playShots(effects: FireEffects, snapshot: SnapshotMessage): void {
  for (const event of snapshot.events) {
    const shot = shotOf(event);
    if (shot) effects.fire(shot);
  }
}

export function mountFireView(source: SnapshotSource, scene: Scene): FireView {
  const effects = createFireEffects(scene);
  let lastTick = -1;
  const unsubscribe = source.onSnapshot((snapshot) => {
    if (snapshot.tick <= lastTick) return;
    lastTick = snapshot.tick;
    playShots(effects, snapshot);
  });
  return {
    step: (seconds) => {
      effects.step(seconds);
    },
    dispose: () => {
      unsubscribe();
      effects.dispose();
    },
  };
}
