import type { Scene } from "@babylonjs/core/scene";
import type { Cell } from "../render/picking";
import { cellAtScreen, rayAtScreen } from "../render/scenePicking";
import type { PixelPoint } from "../ui/canvasPointer";
import type { ClickTarget } from "../ui/commands";
import type { PickedEntity } from "../ui/structurePick";
import { groundTargetAt, type PickingView } from "./battlePicking";
import { clickTargetOf, entityRowAt, isStructureRow } from "./entityPick";
import type { LevelTerrain } from "./levelTerrain";
import { ownerFromWire } from "./protocol";
import type { HoverTarget } from "./tipContent";

export interface PixelTargeting {
  readonly scene: Scene;
  readonly level: LevelTerrain;
  view(): PickingView | undefined;
}

interface Under {
  readonly view: PickingView;
  readonly row: number;
}

function entityUnder(deps: PixelTargeting, pixel: PixelPoint): Under | undefined {
  const view = deps.view();
  if (!view) return undefined;
  const row = entityRowAt(view, rayAtScreen(deps.scene, pixel), pixel);
  return row === undefined ? undefined : { view, row };
}

function cellUnder(deps: PixelTargeting, pixel: PixelPoint): Cell | null {
  return cellAtScreen(deps.scene, pixel, deps.level);
}

export function pickedEntityAt(deps: PixelTargeting, pixel: PixelPoint): PickedEntity | undefined {
  const under = entityUnder(deps, pixel);
  if (!under) return undefined;
  const { id, owner } = under.view.snapshot.entities;
  return {
    id: id[under.row],
    owner: ownerFromWire(owner[under.row]),
    structure: isStructureRow(under.view, under.row),
  };
}

export function clickTargetAt(deps: PixelTargeting, pixel: PixelPoint): ClickTarget | null {
  const cell = cellUnder(deps, pixel);
  const under = entityUnder(deps, pixel);
  if (under) return clickTargetOf(under.view, under.row, cell);
  return cell && groundTargetAt(deps.level, cell);
}

export function hoverTargetAt(deps: PixelTargeting, pixel: PixelPoint): HoverTarget | null {
  const under = entityUnder(deps, pixel);
  if (under) return { kind: "entity", id: under.view.snapshot.entities.id[under.row] };
  const cell = cellUnder(deps, pixel);
  return cell && { kind: "cell", x: cell.x, y: cell.y };
}
