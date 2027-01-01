/** Single source for the layer and purity bans enforced by ESLint and dependency-cruiser. */
const BABYLON_PACKAGE = "@babylonjs";

const PURE_LAYER_NAMES = ["render", "ui", "game", "worker"];

const SIM_LAYER_NAMES = ["sim"];
const WORKER_BANNED_LAYER_NAMES = ["render", "ui"];
const WORKER_GLOBALS = ["window", "document", "localStorage"];

const NONDETERMINISTIC_GLOBALS = [
  "window",
  "document",
  "localStorage",
  "navigator",
  "fetch",
  "crypto",
  "globalThis",
  "self",
  "setTimeout",
  "setInterval",
  "requestAnimationFrame",
];

const CLOCK_AND_RANDOM_PROPERTIES = [
  { object: "Math", property: "random", message: "Use the seeded Rng." },
  { object: "Date", property: "now", message: "No wall-clock time in the sim." },
  { object: "performance", property: "now", message: "No wall-clock time in the sim." },
];

const WORKER_CLOCK_AND_RANDOM_PROPERTIES = [
  { object: "Math", property: "random", message: "Use the seeded Rng." },
  { object: "Date", property: "now", message: "No wall-clock time; use the injected clock." },
];

const WALL_CLOCK_DATE_SYNTAX = [
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    message: "No wall-clock time in the sim.",
  },
  { selector: "CallExpression[callee.name='Date']", message: "No wall-clock time in the sim." },
];

const layerGlobs = (layers) => layers.flatMap((layer) => [`**/${layer}`, `**/${layer}/*`]);

const layerPath = (layers) => `^src/(${layers.join("|")})`;

module.exports = {
  BABYLON_PACKAGE,
  PURE_LAYER_NAMES,
  SIM_LAYER_NAMES,
  WORKER_BANNED_LAYER_NAMES,
  WORKER_GLOBALS,
  WORKER_CLOCK_AND_RANDOM_PROPERTIES,
  NONDETERMINISTIC_GLOBALS,
  CLOCK_AND_RANDOM_PROPERTIES,
  WALL_CLOCK_DATE_SYNTAX,
  layerGlobs,
  layerPath,
};
