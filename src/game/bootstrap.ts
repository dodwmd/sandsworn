import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { loadGameData, type GameData } from "../data/loader";
import { bindResize } from "../render/loop";
import type { Dispose } from "../ui/dom";
import { showError } from "../ui/errorScreen";
import { createApp, type AppEvent } from "./app";
import { createBattleHost } from "./battleHost";
import { createPresenter } from "./presenter";
import { loadProgress, saveProgress } from "./progress";

export interface BootstrapDeps {
  readonly canvas: HTMLCanvasElement;
  readonly root: HTMLElement;
  readonly raw: unknown;
  readonly createEngine: (canvas: HTMLCanvasElement) => AbstractEngine;
}

export interface Bootstrap {
  dispatch: (event: AppEvent) => void;
  dispose: Dispose;
}

const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

function failed(root: HTMLElement, summary: string, error: unknown): Bootstrap {
  const dismiss = showError(root, `${summary}: ${describe(error)}`);
  return { dispatch: () => undefined, dispose: dismiss };
}

function run(deps: BootstrapDeps, data: GameData, engine: AbstractEngine): Bootstrap {
  const { root, canvas } = deps;
  const host = createBattleHost(engine, canvas, data);
  const presenter = createPresenter(root, data, (event) => {
    dispatch(event);
  });
  const stopResize = bindResize(engine);
  let dismissError: Dispose | undefined;
  const fail = (error: unknown): void => {
    host.end();
    presenter.dispose();
    dismissError = showError(root, `Something went wrong: ${describe(error)}`);
  };
  const app = createApp({
    levelIds: [...data.levels.keys()],
    presenter: {
      show(state) {
        if (state.screen !== "battle") host.end();
        presenter.show(state);
      },
    },
    progress: {
      load: () => loadProgress(),
      save: (progress) => {
        saveProgress(progress);
      },
    },
    startBattle: (levelId) => {
      host.start(levelId);
    },
  });
  function dispatch(event: AppEvent): void {
    if (dismissError) return;
    try {
      app.dispatch(event);
    } catch (error) {
      fail(error);
    }
  }
  return {
    dispatch,
    dispose() {
      host.end();
      stopResize();
      presenter.dispose();
      dismissError?.();
      engine.dispose();
    },
  };
}

export function bootstrap(deps: BootstrapDeps): Bootstrap {
  let data: GameData;
  try {
    data = loadGameData(deps.raw);
  } catch (error) {
    return failed(deps.root, "Game data could not be loaded", error);
  }
  let engine: AbstractEngine;
  try {
    engine = deps.createEngine(deps.canvas);
  } catch (error) {
    return failed(deps.root, "Rendering could not start (is WebGL available?)", error);
  }
  return run(deps, data, engine);
}

export function bootstrapDocument(
  doc: Document,
  raw: unknown,
  createEngine: BootstrapDeps["createEngine"],
): Bootstrap {
  const canvas = doc.getElementById("game");
  const root = doc.getElementById("ui");
  if (!(canvas instanceof HTMLCanvasElement) || !(root instanceof HTMLElement)) {
    return failed(doc.body, "Page is missing the #game canvas or #ui element", "cannot mount");
  }
  return bootstrap({ canvas, root, raw, createEngine });
}
