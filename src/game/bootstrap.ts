import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { loadGameData, type GameData } from "../data/loader";
import { bindResize } from "../render/loop";
import type { Dispose } from "../ui/dom";
import { showError } from "../ui/errorScreen";
import { createApp, type App, type AppEvent } from "./app";
import { createBattleHost, type BattleHost } from "./battleHost";
import { createPresenter, type Presenter } from "./presenter";
import { loadProgress, saveProgress } from "./progress";
import type { WorkerTransport } from "./workerTransport";

export interface BootstrapDeps {
  readonly canvas: HTMLCanvasElement;
  readonly root: HTMLElement;
  readonly raw: unknown;
  readonly createEngine: (canvas: HTMLCanvasElement) => AbstractEngine;
  readonly createTransport: () => WorkerTransport;
}

export interface Bootstrap {
  dispatch: (event: AppEvent) => void;
  dispose: Dispose;
}

const STARTUP_HEADING = "Sandsworn could not start";
const RUNTIME_HEADING = "Sandsworn stopped unexpectedly";

const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

function failed(root: HTMLElement, summary: string, error: unknown): Bootstrap {
  const dismiss = showError(root, STARTUP_HEADING, `${summary}: ${describe(error)}`);
  return { dispatch: () => undefined, dispose: dismiss };
}

function buildApp(data: GameData, host: BattleHost, presenter: Presenter): App {
  return createApp({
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
    startBattle: (levelId, houseId) => {
      host.start(levelId, houseId);
    },
  });
}

function run(deps: BootstrapDeps, data: GameData, engine: AbstractEngine): Bootstrap {
  const { root, canvas, createTransport } = deps;
  const host = createBattleHost({
    engine,
    canvas,
    root,
    data,
    createTransport,
    onError: (error) => {
      fail(error);
    },
    onOutcome: (outcome) => {
      dispatch({ type: outcome });
    },
  });
  const presenter = createPresenter(root, data, (event) => {
    dispatch(event);
  });
  const stopResize = bindResize(engine);
  let dismissError: Dispose | undefined;
  const release = (): void => {
    host.end();
    stopResize();
    presenter.dispose();
    engine.dispose();
  };
  function fail(error: unknown): void {
    dismissError = showError(root, RUNTIME_HEADING, `Something went wrong: ${describe(error)}`);
    host.end();
  }
  let app: App;
  try {
    app = buildApp(data, host, presenter);
  } catch (error) {
    release();
    return failed(root, "The game could not be set up", error);
  }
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
      release();
      dismissError?.();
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
  createTransport: BootstrapDeps["createTransport"],
): Bootstrap {
  const canvas = doc.getElementById("game");
  const root = doc.getElementById("ui");
  if (!(canvas instanceof HTMLCanvasElement) || !(root instanceof HTMLElement)) {
    return failed(doc.body, "Page is missing the #game canvas or #ui element", "cannot mount");
  }
  return bootstrap({ canvas, root, raw, createEngine, createTransport });
}
