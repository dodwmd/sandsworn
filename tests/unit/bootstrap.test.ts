// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootstrap, bootstrapDocument, type Bootstrap } from "../../src/game/bootstrap";
import { rawGameContent } from "../../src/game/content";
import { engineHarness, type EngineHarness } from "./support/engineHarness";

let root: HTMLElement;
let canvas: HTMLCanvasElement;
let harness: EngineHarness;
let started: Bootstrap | undefined;

function launch(raw: unknown = rawGameContent): Bootstrap {
  started = bootstrap({ canvas, root, raw, createEngine: () => harness.engine });
  return started;
}

function click(label: string): void {
  const match = [...root.querySelectorAll("button")].find((b) => b.textContent === label);
  if (!match) throw new Error(`no button ${label}`);
  match.click();
}

function enterBattle(): void {
  click("Start");
  click("Play The Meridian Combine");
  click("Continue");
}

beforeEach(() => {
  document.body.replaceChildren();
  root = document.createElement("div");
  canvas = document.createElement("canvas");
  document.body.append(canvas, root);
  harness = engineHarness();
});

afterEach(() => {
  started?.dispose();
  started = undefined;
  vi.restoreAllMocks();
});

describe("bootstrap", () => {
  it("shows the title first and then the house select", () => {
    launch();
    expect(root.textContent).toContain("Sandsworn");
    click("Start");
    expect(root.textContent).toContain("Choose a faction");
    expect(harness.engine.scenes).toHaveLength(0);
  });

  it("builds the level-01 terrain scene and starts the loop on entering a battle", () => {
    launch();
    enterBattle();
    expect(harness.engine.scenes).toHaveLength(1);
    expect(harness.engine.scenes[0].getMeshByName("terrain")?.getTotalVertices()).toBe(96 * 96 * 4);
    expect(harness.runLoop).toHaveBeenCalledTimes(1);
    expect(root.children).toHaveLength(0);
  });

  it("disposes the scene and loop on leaving the battle and rebuilds on retry", () => {
    const { dispatch } = launch();
    enterBattle();
    dispatch({ type: "defeat" });
    expect(harness.engine.scenes).toHaveLength(0);
    expect(harness.stopLoop).toHaveBeenCalledTimes(1);
    expect(root.textContent).toContain("Defeat");
    click("Retry");
    expect(harness.engine.scenes).toHaveLength(1);
    expect(harness.runLoop).toHaveBeenCalledTimes(2);
  });

  it("resizes the engine on window resize until disposed", () => {
    const resize = vi.spyOn(harness.engine, "resize");
    const { dispose } = launch();
    window.dispatchEvent(new Event("resize"));
    expect(resize).toHaveBeenCalledTimes(1);
    dispose();
    window.dispatchEvent(new Event("resize"));
    expect(resize).toHaveBeenCalledTimes(1);
  });

  it("disposes the engine, scene and screen", () => {
    const engineDispose = vi.spyOn(harness.engine, "dispose");
    const { dispose } = launch();
    enterBattle();
    dispose();
    expect(harness.engine.scenes).toHaveLength(0);
    expect(engineDispose).toHaveBeenCalledTimes(1);
    expect(root.children).toHaveLength(0);
  });

  it("shows an error and creates no engine when the game data is invalid", () => {
    const createEngine = vi.fn(() => harness.engine);
    started = bootstrap({ canvas, root, raw: {}, createEngine });
    expect(root.querySelector('[role="alert"]')?.textContent).toContain("Invalid game data");
    expect(createEngine).not.toHaveBeenCalled();
  });

  it("shows an error when the engine cannot start", () => {
    started = bootstrap({
      canvas,
      root,
      raw: rawGameContent,
      createEngine: () => {
        throw new Error("WebGL not supported");
      },
    });
    const alert = root.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("WebGL not supported");
    expect(root.querySelector("button")).toBeNull();
  });

  it("shows an error and releases the battle when the battle view fails", () => {
    harness.runLoop.mockImplementation(() => {
      throw new Error("loop failed");
    });
    const { dispatch } = launch();
    dispatch({ type: "start" });
    dispatch({ type: "selectHouse", houseId: "meridian" });
    dispatch({ type: "begin" });
    expect(root.querySelector('[role="alert"]')?.textContent).toContain("loop failed");
    expect(harness.engine.scenes).toHaveLength(0);
    dispatch({ type: "defeat" });
    expect(root.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("removes the error screen on dispose", () => {
    const { dispose } = launch({});
    dispose();
    expect(root.children).toHaveLength(0);
  });
});

describe("bootstrapDocument", () => {
  it("mounts into #game and #ui", () => {
    document.body.innerHTML = '<canvas id="game"></canvas><div id="ui"></div>';
    started = bootstrapDocument(document, rawGameContent, () => harness.engine);
    expect(document.getElementById("ui")?.textContent).toContain("Sandsworn");
  });

  it("reports missing elements on the body instead of a blank page", () => {
    document.body.innerHTML = '<div id="ui"></div>';
    started = bootstrapDocument(document, rawGameContent, () => harness.engine);
    expect(document.body.textContent).toContain("#game");
  });

  it("reports a #game that is not a canvas", () => {
    document.body.innerHTML = '<div id="game"></div><div id="ui"></div>';
    started = bootstrapDocument(document, rawGameContent, () => harness.engine);
    expect(document.body.textContent).toContain("#game");
  });
});
