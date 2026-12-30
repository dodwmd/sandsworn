import type { Scene } from "@babylonjs/core/scene";
import {
  createFireEffects,
  type FireEffects,
  type FireEnd,
  type Shot,
} from "../render/fireEffects";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { SnapshotMessage } from "./protocol";
import type { SnapshotSource } from "./snapshotFeed";

export interface FireView {
  step(deltaSeconds: number): void;
  dispose(): void;
}

function isCoordinate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function endOf(x: unknown, y: unknown): FireEnd | null | undefined {
  if (x === undefined && y === undefined) return undefined;
  return isCoordinate(x) && isCoordinate(y) ? { x, y } : null;
}

export function shotOf(event: SnapshotMessage["events"][number]): Shot | undefined {
  if (event.type !== "unitFired" || typeof event.owner !== "number") return undefined;
  const from = endOf(event.x, event.y);
  const to = endOf(event.targetX, event.targetY);
  if (from === null || to === null || (!from && !to)) return undefined;
  return { own: event.owner === LOCAL_PLAYER, from, to };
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
