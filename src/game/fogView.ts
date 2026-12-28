import type { Scene } from "@babylonjs/core/scene";
import { createFogLayer } from "../render/fogLayer";
import type { LevelTerrain } from "./levelTerrain";
import type { SnapshotMessage } from "./protocol";
import { createVisPresenter, type VisPresenter } from "./visPresenter";

export function mountFogView(
  scene: Scene,
  level: LevelTerrain,
  latest: () => SnapshotMessage | undefined,
): VisPresenter {
  const map = { width: level.width, height: level.height };
  return createVisPresenter(latest, map, createFogLayer(scene, map));
}
