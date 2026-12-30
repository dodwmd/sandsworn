import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { mouse } from "../../ui/support/pointerFixture";
import { type Row } from "./snapshotFixtures";
import {
  battle,
  data,
  deliverMore,
  ENEMY,
  harness,
  OWN,
  pixelOf,
  structureRow,
} from "./battleFixture";

export const YARD_ID = 33;
export const ENEMY_YARD_ID = 34;
const shippedYard = data.structures.get("yard");
if (!shippedYard) throw new Error("shipped data lacks the yard");
export const yard = shippedYard;
export const ownYard = (): Row => structureRow(YARD_ID, OWN, 40, 40);
export const enemyYard = (): Row => structureRow(ENEMY_YARD_ID, ENEMY, 60, 40);

export function click(
  x: number,
  z: number,
  modifiers: { shiftKey?: boolean; ctrlKey?: boolean; detail?: number } = {},
): void {
  const at = pixelOf(x, z);
  mouse(battle.canvas, "mousedown", at);
  mouse(window, "mouseup", at, modifiers);
}

export const panel = (): HTMLElement | null => battle.root.querySelector(".ui-structure");
export const frame = (): Mesh | null =>
  harness.engine.scenes[0].getMeshByName("structure-selection") as Mesh | null;
export const rings = (): Mesh | null =>
  harness.engine.scenes[0].getMeshByName("selection-rings") as Mesh | null;

const SPARE_ID = 35;
export const spare = (): Row => structureRow(SPARE_ID, OWN, 30, 45);

export function selectOwnYard(): void {
  deliverMore([ownYard(), spare(), enemyYard()]);
  click(41.5, 41.5);
  harness.frame();
}
