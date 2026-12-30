// @vitest-environment happy-dom
import type { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { ATTACK_MOVE_KEY, DISMISS_KEY } from "../../src/ui/bindings";
import { mouse, press } from "../ui/support/pointerFixture";
import {
  battle,
  harness,
  pixelOf,
  selectOwnTank,
  startBattleFixture,
} from "./support/battleFixture";

startBattleFixture();

const scene = (): Scene => harness.engine.scenes[0];

describe("the attack-move cursor in the battle", () => {
  it("lives in the scene, so Babylon's pointer-move cursor reset keeps it", () => {
    selectOwnTank();
    press(ATTACK_MOVE_KEY);
    expect(scene().defaultCursor).toBe("crosshair");
    mouse(battle.canvas, "mousemove", pixelOf(44.5, 44.5));
    expect(scene().defaultCursor).toBe("crosshair");
  });

  it("is not shown with nothing selected, and is dropped by Escape", () => {
    press(ATTACK_MOVE_KEY);
    expect(scene().defaultCursor).toBe("");
    selectOwnTank();
    press(ATTACK_MOVE_KEY);
    press(DISMISS_KEY);
    expect(scene().defaultCursor).toBe("");
  });

  it("goes when the order is sent", () => {
    selectOwnTank();
    press(ATTACK_MOVE_KEY);
    const at = pixelOf(44.5, 44.5);
    mouse(battle.canvas, "mousedown", at);
    mouse(window, "mouseup", at);
    expect(scene().defaultCursor).toBe("");
  });
});
