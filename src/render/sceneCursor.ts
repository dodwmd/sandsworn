import type { Scene } from "@babylonjs/core/scene";

export interface SceneCursor {
  set(cursor: string): void;
}

export function createSceneCursor(scene: Scene, canvas: HTMLElement): SceneCursor {
  return {
    set(cursor) {
      scene.defaultCursor = cursor;
      canvas.style.cursor = cursor;
    },
  };
}
