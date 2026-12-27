// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadGameData } from "../../src/data/loader";
import { bootstrap, bootstrapDocument, type Bootstrap } from "../../src/game/bootstrap";
import { rawGameContent } from "../../src/data/content";
import { loadProgress } from "../../src/game/progress";
import { stubCanvasContext } from "./support/controlsHooks";
import { engineHarness, type EngineHarness } from "./support/engineHarness";
import { transportFactory } from "./support/fakeWorkerTransport";

let root: HTMLElement;
let canvas: HTMLCanvasElement;
let harness: EngineHarness;
let started: Bootstrap | undefined;
let workers: ReturnType<typeof transportFactory>;

function launch(raw: unknown = rawGameContent): Bootstrap {
  started = bootstrap({
    canvas,
    root,
    raw,
    createEngine: () => harness.engine,
    createTransport: workers.create,
  });
  return started;
}

function winTitle(): string {
  const beat = [...loadGameData(rawGameContent).story.values()].find(
    (b) => b.kind === "debrief-win" && b.levelId === "level-01" && b.factionId === "meridian",
  );
  if (!beat) throw new Error("no win beat");
  return beat.title;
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

function failNextFrame(): void {
  vi.spyOn(harness.engine.scenes[0], "render").mockImplementation(() => {
    throw new Error("frame failed");
  });
}

beforeEach(() => {
  stubCanvasContext();
  document.body.replaceChildren();
  root = document.createElement("div");
  canvas = document.createElement("canvas");
  document.body.append(canvas, root);
  harness = engineHarness();
  workers = transportFactory();
  localStorage.clear();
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
    expect([...root.children].map((child) => child.className).sort()).toEqual([
      "ui-minimap",
      "ui-selection-box",
    ]);
  });

  it("disposes the scene and loop on leaving the battle and rebuilds on retry", () => {
    const { dispatch } = launch();
    enterBattle();
    dispatch({ type: "defeat" });
    expect(harness.engine.scenes).toHaveLength(0);
    expect(harness.stopLoop).toHaveBeenCalledTimes(1);
    expect(root.textContent).toContain("Defeat");
    expect(root.querySelector(".ui-minimap")).toBeNull();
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

  it("removes the title screen when disposed while it is showing", () => {
    const { dispose } = launch();
    expect(root.children.length).toBeGreaterThan(0);
    dispose();
    expect(root.children).toHaveLength(0);
  });

  it("shows an error and creates no engine when the game data is invalid", () => {
    const createEngine = vi.fn(() => harness.engine);
    started = bootstrap({ canvas, root, raw: {}, createEngine, createTransport: workers.create });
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
      createTransport: workers.create,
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
    expect(root.querySelector("button")).toBeNull();
    expect(harness.engine.scenes).toHaveLength(0);
    dispatch({ type: "defeat" });
    expect(root.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("stops the loop and shows an error when a frame throws", () => {
    launch();
    enterBattle();
    failNextFrame();
    harness.frame();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain("frame failed");
    expect(harness.stopLoop).toHaveBeenCalledTimes(1);
    expect(harness.engine.scenes).toHaveLength(0);
  });

  it("titles a mid-battle failure as a runtime failure, not a start-up failure", () => {
    launch();
    enterBattle();
    failNextFrame();
    harness.frame();
    expect(root.querySelector("h1")?.textContent).toBe("Sandsworn stopped unexpectedly");
  });

  it("ignores dispatch after a start-up failure and leaves the alert", () => {
    const failedStart = bootstrap({
      canvas,
      root,
      raw: {},
      createEngine: () => harness.engine,
      createTransport: workers.create,
    });
    started = failedStart;
    failedStart.dispatch({ type: "start" });
    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(root.querySelector("button")).toBeNull();
    expect(harness.engine.scenes).toHaveLength(0);
  });

  it("titles a start-up failure as such", () => {
    started = bootstrap({
      canvas,
      root,
      raw: {},
      createEngine: () => harness.engine,
      createTransport: workers.create,
    });
    expect(root.querySelector("h1")?.textContent).toBe("Sandsworn could not start");
  });

  it("still shows the error screen when ending the battle throws", () => {
    launch();
    enterBattle();
    const scene = harness.engine.scenes[0];
    vi.spyOn(scene, "render").mockImplementation(() => {
      throw new Error("frame failed");
    });
    const sceneDispose = vi.spyOn(scene, "dispose").mockImplementation(() => {
      throw new Error("dispose failed");
    });
    expect(() => {
      harness.frame();
    }).toThrow("dispose failed");
    expect(root.querySelector('[role="alert"]')?.textContent).toContain("frame failed");
    sceneDispose.mockRestore();
  });

  it("removes the runtime error screen when disposed after a failure", () => {
    const { dispose } = launch();
    enterBattle();
    failNextFrame();
    harness.frame();
    dispose();
    expect(root.querySelector('[role="alert"]')).toBeNull();
    expect(root.children).toHaveLength(0);
  });

  it("shows an error and releases the engine when the app cannot be constructed", () => {
    const engineDispose = vi.spyOn(harness.engine, "dispose");
    const resize = vi.spyOn(harness.engine, "resize");
    vi.spyOn(root, "replaceChildren").mockImplementationOnce(() => {
      throw new Error("cannot mount title");
    });
    launch();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain("cannot mount title");
    expect(engineDispose).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("resize"));
    expect(resize).not.toHaveBeenCalled();
  });

  it("removes the camera key listeners from the window on dispose", () => {
    const remove = vi.spyOn(window, "removeEventListener");
    const { dispose } = launch();
    enterBattle();
    dispose();
    expect(remove.mock.calls.map(([type]) => type)).toContain("keydown");
  });

  it("shows the win story beat and saves progress on a victory", () => {
    const { dispatch } = launch();
    enterBattle();
    dispatch({ type: "victory" });
    expect(root.textContent).toContain("Victory");
    expect(root.textContent).toContain(winTitle());
    expect(loadProgress().completedLevels["level-01"]).toEqual(["meridian"]);
  });

  it("removes the error screen on dispose", () => {
    const { dispose } = launch({});
    dispose();
    expect(root.children).toHaveLength(0);
  });
});

describe("bootstrapDocument", () => {
  it("mounts into #game and #ui and passes its transport factory to the battle", () => {
    document.body.innerHTML = '<canvas id="game"></canvas><div id="ui"></div>';
    started = bootstrapDocument(document, rawGameContent, () => harness.engine, workers.create);
    expect(document.getElementById("ui")?.textContent).toContain("Sandsworn");
    root = document.getElementById("ui") ?? root;
    enterBattle();
    expect(workers.created).toHaveLength(1);
  });

  it("reports missing elements on the body instead of a blank page", () => {
    document.body.innerHTML = '<div id="ui"></div>';
    started = bootstrapDocument(document, rawGameContent, () => harness.engine, workers.create);
    expect(document.body.textContent).toContain("#game");
  });

  it("reports a #game that is not a canvas", () => {
    document.body.innerHTML = '<div id="game"></div><div id="ui"></div>';
    started = bootstrapDocument(document, rawGameContent, () => harness.engine, workers.create);
    expect(document.body.textContent).toContain("#game");
  });

  it("starts the worker for the chosen house on entering a battle", () => {
    launch();
    enterBattle();
    expect(workers.created).toHaveLength(1);
    expect(workers.created[0].posted).toEqual([
      { type: "init", level: "level-01", factions: ["meridian", "tessarine"], seed: 1 },
    ]);
  });

  it("shows the runtime error screen and closes the worker when the worker reports an error", () => {
    launch();
    enterBattle();
    workers.created[0].deliver({ type: "error", message: "step failed: boom" });
    expect(root.querySelector("h1")?.textContent).toBe("Sandsworn stopped unexpectedly");
    expect(root.querySelector('[role="alert"]')?.textContent).toContain("step failed: boom");
    expect(workers.created[0].closed).toBe(1);
    expect(harness.engine.scenes).toHaveLength(0);
  });

  it("closes the worker when the battle ends", () => {
    const { dispatch } = launch();
    enterBattle();
    dispatch({ type: "defeat" });
    expect(workers.created[0].closed).toBe(1);
  });

  it("closes the worker when the game is disposed mid-battle", () => {
    const { dispose } = launch();
    enterBattle();
    dispose();
    expect(workers.created[0].closed).toBe(1);
  });

  it("seats the player as the house they chose", () => {
    launch();
    click("Start");
    click("Play The Tessarine Clans");
    click("Continue");
    expect(workers.created[0].posted).toMatchObject([
      { factions: ["tessarine", expect.anything()] },
    ]);
  });
});
