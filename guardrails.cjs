/** Single source for the layer and purity bans enforced by ESLint and dependency-cruiser. */
const BABYLON_PACKAGE = "@babylonjs";

const LAYER_BANS = {
  "sim-is-pure": {
    comment: "Simulation must not depend on rendering, UI, game shell, worker or the 3D engine.",
    from: ["sim", "ai"],
    to: ["render", "ui", "game", "worker"],
    babylon: true,
  },
  "ai-does-not-import-sim": {
    comment: "The AI consumes snapshots and emits commands; it never imports the simulation.",
    from: ["ai"],
    to: ["sim"],
  },
  "data-is-pure": {
    comment: "Data is plain content: no layer above it and no engine.",
    from: ["data"],
    to: ["render", "ui", "game", "worker", "sim", "ai"],
    babylon: true,
  },
  "render-is-below-ui-and-game": {
    comment: "Render never imports the UI or the game shell; both sit above it.",
    from: ["render"],
    to: ["ui", "game"],
  },
  "game-does-not-import-ai": {
    comment: "The AI runs inside the worker; the game layer never imports it.",
    from: ["game"],
    to: ["ai"],
  },
  "render-ui-dont-mutate-sim": {
    comment: "Render and UI talk to the sim only through the game layer's client.",
    from: ["render", "ui"],
    to: ["sim", "ai", "worker"],
  },
  "game-does-not-import-worker": {
    comment: "The game layer reaches the worker only through new Worker(new URL(...)).",
    from: ["game"],
    to: ["worker"],
  },
  "worker-is-headless": {
    comment: "The worker host must not depend on rendering, UI or the 3D engine.",
    from: ["worker"],
    to: ["render", "ui"],
    babylon: true,
  },
  "shared-is-neutral": {
    comment: "Shared code may be imported by every layer and imports nothing from them.",
    from: ["shared"],
    to: ["sim", "ai", "render", "ui", "game", "worker", "data"],
    babylon: true,
  },
};

const DETERMINISTIC_LAYERS = ["sim", "ai", "shared", "data"];
const WORKER_LAYERS = ["worker"];

const WORKER_GLOBALS = ["window", "document", "localStorage"];

const NONDETERMINISTIC_GLOBALS = [
  ...WORKER_GLOBALS,
  "navigator",
  "fetch",
  "crypto",
  "globalThis",
  "self",
  "setTimeout",
  "setInterval",
  "requestAnimationFrame",
];

const AMBIENT_SCHEDULING_GLOBALS = [
  { name: "requestIdleCallback", message: "No idle scheduling; advance state on the sim tick." },
  { name: "queueMicrotask", message: "No microtask scheduling; advance state on the sim tick." },
  { name: "setImmediate", message: "No deferred callbacks; advance state on the sim tick." },
  { name: "Intl", message: "Locale and clock dependent; format in the ui." },
];

const MATH_RANDOM = { object: "Math", property: "random", message: "Use the seeded Rng." };

const CLOCK_AND_RANDOM_PROPERTIES = [
  MATH_RANDOM,
  { object: "Date", property: "now", message: "No wall-clock time in the sim." },
  { object: "performance", property: "now", message: "No wall-clock time in the sim." },
];

const WORKER_CLOCK_AND_RANDOM_PROPERTIES = [
  MATH_RANDOM,
  { object: "Date", property: "now", message: "No wall-clock time; use the injected clock." },
];

const DATE_NAMED_MEMBERS = "/^(UTC|now)$/";

const DATE_ALLOWED_POSITIONS = [
  "MemberExpression[computed=false] > Identifier.property",
  `MemberExpression[computed=false][property.name=${DATE_NAMED_MEMBERS}] > Identifier.object`,
  "NewExpression > Identifier.callee",
  "CallExpression > Identifier.callee",
  "TSTypeReference > Identifier.typeName",
  "TSTypeQuery > Identifier.exprName",
  "BinaryExpression[operator='instanceof'] > Identifier.right",
  "UnaryExpression[operator='typeof'] > Identifier.argument",
  "Property[computed=false] > Identifier.key",
  "PropertyDefinition[computed=false] > Identifier.key",
  "TSPropertySignature[computed=false] > Identifier.key",
];

const DATE_USED_AS_VALUE = `Identifier[name='Date']:not(:matches(${DATE_ALLOWED_POSITIONS.join(", ")}))`;

const WALL_CLOCK_DATE_SYNTAX = [
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    message: "No wall-clock time in the sim.",
  },
  { selector: "CallExpression[callee.name='Date']", message: "No wall-clock time in the sim." },
  {
    selector: DATE_USED_AS_VALUE,
    message:
      "Date is allowed only as a type, in instanceof or typeof, as Date.UTC, or built with new Date(n); use the sim tick for time and the seeded Rng for randomness.",
  },
];

const layerPath = (layers) => `^src/(${layers.join("|")})`;

const babylonPath = `node_modules/.*${BABYLON_PACKAGE}/`;

const unique = (items) => [...new Set(items)];

const bansFrom = (layer) => Object.values(LAYER_BANS).filter((ban) => ban.from.includes(layer));

const layersWithBans = () => unique(Object.values(LAYER_BANS).flatMap((ban) => ban.from));

const bannedImportPatterns = (layer) => {
  const bans = bansFrom(layer);
  const layers = unique(bans.flatMap((ban) => ban.to)).map((name) => `**/${name}`);
  return bans.some((ban) => ban.babylon) ? [`${BABYLON_PACKAGE}/*`, ...layers] : layers;
};

const cruiserLayerRules = () =>
  Object.entries(LAYER_BANS).map(([name, { comment, from, to, babylon }]) => ({
    name,
    comment,
    severity: "error",
    from: { path: layerPath(from) },
    to: { path: babylon ? [layerPath(to), babylonPath] : layerPath(to) },
  }));

const layerFiles = (layers) => layers.map((layer) => `src/${layer}/**/*.ts`);

module.exports = {
  LAYER_BANS,
  DETERMINISTIC_LAYERS,
  WORKER_LAYERS,
  WORKER_GLOBALS,
  WORKER_CLOCK_AND_RANDOM_PROPERTIES,
  NONDETERMINISTIC_GLOBALS,
  AMBIENT_SCHEDULING_GLOBALS,
  CLOCK_AND_RANDOM_PROPERTIES,
  WALL_CLOCK_DATE_SYNTAX,
  bannedImportPatterns,
  cruiserLayerRules,
  layerFiles,
  layersWithBans,
};
