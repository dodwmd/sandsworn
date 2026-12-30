import type { Scene } from "@babylonjs/core/scene";
import { cellAtScreen, rayAtScreen } from "../render/scenePicking";
import type { PixelPoint } from "../ui/canvasPointer";
import { targetNear, type PickingView } from "./battlePicking";
import { entityUnderRay } from "./hoverPick";
import type { LevelTerrain } from "./levelTerrain";
import type { HoverTarget } from "./tipContent";

export interface HoverTargeting {
  readonly scene: Scene;
  readonly level: LevelTerrain;
  view(): PickingView | undefined;
}

function entityAt(deps: HoverTargeting, pixel: PixelPoint): HoverTarget | undefined {
  const view = deps.view();
  if (!view) return undefined;
  const id = entityUnderRay(view, rayAtScreen(deps.scene, pixel));
  if (id !== undefined) return { kind: "entity", id };
  const near = targetNear(view, pixel);
  return near?.kind === "entity" ? { kind: "entity", id: near.id } : undefined;
}

export function hoverTargetAt(deps: HoverTargeting, pixel: PixelPoint): HoverTarget | null {
  const entity = entityAt(deps, pixel);
  if (entity) return entity;
  const cell = cellAtScreen(deps.scene, pixel, deps.level);
  return cell && { kind: "cell", x: cell.x, y: cell.y };
}
