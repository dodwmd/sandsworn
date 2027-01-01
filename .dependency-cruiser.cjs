const {
  BABYLON_PACKAGE,
  PURE_LAYER_NAMES,
  SIM_LAYER_NAMES,
  WORKER_BANNED_LAYER_NAMES,
  layerPath,
} = require("./guardrails.cjs");

const BABYLON = `node_modules/.*${BABYLON_PACKAGE}/`;

/** Architecture rules: the sim is pure; layers only depend downwards. */
module.exports = {
  forbidden: [
    { name: "no-circular", severity: "error", from: {}, to: { circular: true } },
    {
      name: "sim-is-pure",
      comment: "Simulation must not depend on rendering, UI, game shell, worker or the 3D engine.",
      severity: "error",
      from: { path: "^src/(sim|ai)" },
      to: { path: [layerPath(PURE_LAYER_NAMES), BABYLON] },
    },
    {
      name: "ai-does-not-import-sim",
      comment: "The AI consumes snapshots and emits commands; it never imports the simulation.",
      severity: "error",
      from: { path: "^src/ai" },
      to: { path: layerPath(SIM_LAYER_NAMES) },
    },
    {
      name: "data-is-pure",
      severity: "error",
      from: { path: "^src/data" },
      to: { path: [layerPath([...PURE_LAYER_NAMES, ...SIM_LAYER_NAMES, "ai"]), BABYLON] },
    },
    {
      name: "render-is-below-ui-and-game",
      comment: "Render never imports the UI or the game shell; both sit above it.",
      severity: "error",
      from: { path: "^src/render" },
      to: { path: "^src/(ui|game)" },
    },
    {
      name: "game-does-not-import-ai",
      comment: "The AI runs inside the worker; the game layer never imports it.",
      severity: "error",
      from: { path: "^src/game" },
      to: { path: "^src/ai" },
    },
    {
      name: "render-ui-dont-mutate-sim",
      comment: "Render and UI talk to the sim only through the game layer's client.",
      severity: "error",
      from: { path: "^src/(render|ui)" },
      to: { path: "^src/(sim|ai|worker)" },
    },
    {
      name: "game-does-not-import-worker",
      comment: "The game layer reaches the worker only through new Worker(new URL(...)).",
      severity: "error",
      from: { path: "^src/game" },
      to: { path: "^src/worker" },
    },
    {
      name: "worker-is-headless",
      comment: "The worker host must not depend on rendering, UI or the 3D engine.",
      severity: "error",
      from: { path: "^src/worker" },
      to: { path: [layerPath(WORKER_BANNED_LAYER_NAMES), BABYLON] },
    },
    {
      name: "shared-is-neutral",
      comment: "Shared code may be imported by every layer and imports nothing from them.",
      severity: "error",
      from: { path: "^src/shared" },
      to: { path: ["^src/(sim|ai|render|ui|game|worker|data)", BABYLON] },
    },
    {
      name: "no-orphans",
      severity: "warn",
      from: { orphan: true, pathNot: ["\\.d\\.ts$", "main\\.ts$"] },
      to: {},
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    doNotFollow: { path: "node_modules" },
  },
};
