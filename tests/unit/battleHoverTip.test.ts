// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { levelTerrain } from "../../src/game/levelTerrain";
import type { SnapshotMessage } from "../../src/game/protocol";
import { GLINT_CODE } from "../../src/shared/terrainCodes";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { cellAtScreen } from "../../src/render/scenePicking";
import { mouse } from "../ui/support/pointerFixture";
import { snapshotOfRows } from "./support/snapshotFixtures";
import {
  battle,
  data,
  deliverMore,
  ENEMY,
  harness,
  OWN_TANK,
  pixelOf,
  startBattleFixture,
  structureRow,
  unitRow,
} from "./support/battleFixture";

startBattleFixture();

const ENEMY_YARD = 31;
const HOVER_TICK = 5;
const NEAR_MISS_PX = 10;

function tipText(): string | undefined {
  const tip = battle.root.querySelector<HTMLElement>('[role="tooltip"]');
  return tip && !tip.hidden ? tip.textContent : undefined;
}

function hover(x: number, z: number): void {
  mouse(battle.canvas, "mousemove", pixelOf(x, z));
  harness.frame();
}

function roofPixel(x: number, height: number, z: number): [number, number] {
  const scene = harness.engine.scenes[0];
  const camera = scene.activeCamera;
  if (!camera) throw new Error("no camera");
  const port = camera.viewport.toGlobal(
    harness.engine.getRenderWidth(),
    harness.engine.getRenderHeight(),
  );
  const at = Vector3.Project(
    new Vector3(x, height, z),
    Matrix.IdentityReadOnly,
    camera.getViewMatrix().multiply(camera.getProjectionMatrix()),
    port,
  );
  return [at.x, at.y];
}

function level01Ground(): ReturnType<typeof levelTerrain> {
  const level = data.levels.get("level-01");
  if (!level) throw new Error("no level-01");
  return levelTerrain(level);
}

function nearbyGlintTile(): number {
  const ground = level01Ground();
  const centre = Math.floor(ground.width / 2) + Math.floor(ground.height / 2) * ground.width;
  const index = ground.terrain.findIndex((code, tile) => code === GLINT_CODE && tile > centre);
  if (index < 0) throw new Error("no glint tile");
  return index;
}

function deliverGlint(tile: number, amount: number, tick: number): void {
  const base = snapshotOfRows(tick, []);
  const message: SnapshotMessage = { ...base, glint: Int32Array.of(tile, amount) };
  battle.transport.deliver(message);
}

describe("the mouse tip in a battle", () => {
  it("names an own unit with its health and order", () => {
    hover(48.5, 48.5);
    expect(tipText()).toMatch(/^Medium TankYoursHealth 1 \/ \d+Order: Idle$/);
  });

  it("names a unit when the pointer is a few pixels off its body, as a click would select it", () => {
    const [sx, sy] = pixelOf(48.5, 48.5);
    mouse(battle.canvas, "mousemove", [sx, sy + NEAR_MISS_PX]);
    harness.frame();
    expect(tipText()).toMatch(/^Medium TankYours/);
  });

  it("names an enemy unit without its order", () => {
    hover(44.5, 52.5);
    expect(tipText()).toMatch(/^Medium TankEnemyHealth 1 \/ \d+$/);
  });

  it("names a structure with its owner and health", () => {
    deliverMore([structureRow(ENEMY_YARD, ENEMY, 60, 60), unitRow(OWN_TANK, 0, 48.5, 48.5)]);
    hover(61, 61);
    expect(tipText()).toMatch(/^Founding YardEnemyHealth 1 \/ 3000/);
  });

  it("names a structure when the pointer is on its roof, which the ground behind it hides", () => {
    deliverMore([structureRow(ENEMY_YARD, ENEMY, 60, 60), unitRow(OWN_TANK, 0, 48.5, 48.5)]);
    const [sx, sy] = roofPixel(61.5, 0.85, 60.6);
    const ground = cellAtScreen(harness.engine.scenes[0], { sx, sy }, level01Ground());
    expect(ground?.y).toBeLessThan(60);
    mouse(battle.canvas, "mousemove", [sx, sy]);
    harness.frame();
    expect(tipText()).toMatch(/^Founding YardEnemy/);
  });

  it("says how much glint lies on the one tile under the pointer", () => {
    const tile = nearbyGlintTile();
    const { width } = level01Ground();
    deliverGlint(tile, 37, HOVER_TICK);
    hover((tile % width) + 0.5, Math.floor(tile / width) + 0.5);
    expect(tipText()).toBe("Glint: 37");
    deliverGlint(tile, 0, HOVER_TICK + 1);
    harness.frame();
    expect(tipText()).toBe("Sand");
  });

  it("is hidden under the hint banner, which the tip cover list includes", () => {
    const tile = nearbyGlintTile();
    const { width } = level01Ground();
    deliverGlint(tile, 37, HOVER_TICK);
    const hint = document.createElement("p");
    hint.className = "ui-hud-hint";
    hint.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 100000, bottom: 100000 }) as DOMRect;
    battle.root.append(hint);
    hover((tile % width) + 0.5, Math.floor(tile / width) + 0.5);
    expect(tipText()).toBeUndefined();
  });

  it("goes away when the pointer leaves the canvas", () => {
    hover(48.5, 48.5);
    battle.canvas.dispatchEvent(new MouseEvent("mouseleave"));
    harness.frame();
    expect(tipText()).toBeUndefined();
  });
});
