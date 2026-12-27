import type { Scene } from "@babylonjs/core/scene";
import { createFogLayer } from "../render/fogLayer";
import { FACTION_PALETTE } from "../render/meshes";
import { createMinimapView } from "../ui/minimapView";
import type { LevelTerrain } from "./levelTerrain";
import type { SnapshotMessage } from "./protocol";
import { createVisPresenter, type VisPresenter } from "./visPresenter";

export const LOCAL_PLAYER = 0;
const COLOR_MAX = 255;

export interface FogViews extends VisPresenter {
  dispose(): void;
}

function minimapColors(): readonly (readonly [number, number, number])[] {
  return FACTION_PALETTE.map(([r, g, b]) => [r * COLOR_MAX, g * COLOR_MAX, b * COLOR_MAX]);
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
    { map, viewerOwner: LOCAL_PLAYER, ownerColors: minimapColors() },
    { fog, minimap },
  );
  return {
    step: presenter.step,
    dispose() {
      canvas.remove();
      fog.dispose();
    },
  };
}
