import type { Scene } from "@babylonjs/core/scene";
import { createFogLayer } from "../render/fogLayer";
import { createMinimapView } from "../ui/minimapView";
import { LOCAL_PLAYER, minimapOwnerColors } from "./ownerColors";
import type { LevelTerrain } from "./levelTerrain";
import type { SnapshotMessage } from "./protocol";
import { createVisPresenter, type VisPresenter } from "./visPresenter";

export interface FogViews extends VisPresenter {
  dispose(): void;
}

export function mountFogViews(
  scene: Scene,
  level: LevelTerrain,
  latest: () => SnapshotMessage | undefined,
): FogViews {
  const map = { width: level.width, height: level.height };
  const canvas = document.createElement("canvas");
  canvas.className = "minimap";
  const minimap = createMinimapView(canvas, map, level.terrain);
  const fog = createFogLayer(scene, map);
  document.body.append(canvas);
  const presenter = createVisPresenter(
    latest,
    { map, viewerOwner: LOCAL_PLAYER, ownerColors: minimapOwnerColors() },
    { fog, minimap },
  );
  return {
    step: presenter.step,
    dispose() {
      canvas.remove();
    },
  };
}
