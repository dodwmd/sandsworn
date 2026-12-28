const PURE_IMPORT_PATTERNS = ["@babylonjs/*", "**/render/*", "**/ui/*", "**/game/*", "**/worker/*"];

export const purityConfigs = [
  {
    files: ["src/sim/**/*.ts", "src/ai/**/*.ts", "src/shared/**/*.ts"],
    rules: {
      "no-restricted-globals": ["error", "window", "document", "localStorage"],
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "Use the seeded Rng." },
        { object: "Date", property: "now", message: "No wall-clock time in the sim." },
        { object: "performance", property: "now", message: "No wall-clock time in the sim." },
      ],
      "no-restricted-imports": ["error", { patterns: PURE_IMPORT_PATTERNS }],
    },
  },
  {
    files: ["src/ai/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [...PURE_IMPORT_PATTERNS, "**/sim/*"] }],
    },
  },
  {
    files: ["src/worker/**/*.ts"],
    rules: {
      "no-restricted-globals": ["error", "window", "document", "localStorage"],
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "Use the seeded Rng." },
        { object: "Date", property: "now", message: "No wall-clock time; use the injected clock." },
      ],
      "no-restricted-imports": ["error", { patterns: ["@babylonjs/*", "**/render/*", "**/ui/*"] }],
    },
  },
];
