// @vitest-environment happy-dom
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it } from "vitest";
import { createSceneCursor } from "../../src/render/sceneCursor";

const engines: NullEngine[] = [];

function setup(): { scene: Scene; canvas: HTMLCanvasElement } {
  const engine = new NullEngine();
  engines.push(engine);
  return { scene: new Scene(engine), canvas: document.createElement("canvas") };
}

afterEach(() => {
  engines.splice(0).forEach((engine) => {
    engine.dispose();
  });
});

describe("scene cursor", () => {
  it("sets the scene default cursor, which Babylon writes back on every pointer move", () => {
    const { scene, canvas } = setup();
    createSceneCursor(scene, canvas).set("crosshair");
    expect(scene.defaultCursor).toBe("crosshair");
  });

  it("shows the cursor on the canvas at once, before any pointer move", () => {
    const { scene, canvas } = setup();
    createSceneCursor(scene, canvas).set("crosshair");
    expect(canvas.style.cursor).toBe("crosshair");
  });

  it("goes back to the default when set to an empty cursor", () => {
    const { scene, canvas } = setup();
    const cursor = createSceneCursor(scene, canvas);
    cursor.set("crosshair");
    cursor.set("");
    expect([scene.defaultCursor, canvas.style.cursor]).toEqual(["", ""]);
  });
});
