import js from "@eslint/js";
import tseslint from "typescript-eslint";
import sonarjs from "eslint-plugin-sonarjs";
import prettier from "eslint-config-prettier";

import guardrails from "./guardrails.cjs";

const {
  BABYLON_PACKAGE,
  PURE_LAYER_NAMES,
  NONDETERMINISTIC_GLOBALS,
  CLOCK_AND_RANDOM_PROPERTIES,
  WALL_CLOCK_DATE_SYNTAX,
  layerGlobs,
} = guardrails;

const PURE_IMPORT_PATTERNS = [`${BABYLON_PACKAGE}/*`, ...layerGlobs(PURE_LAYER_NAMES)];
const DATA_IMPORT_PATTERNS = [...PURE_IMPORT_PATTERNS, ...layerGlobs(["sim", "ai"])];
const PURE_RULES = {
  "no-restricted-globals": ["error", ...NONDETERMINISTIC_GLOBALS],
  "no-restricted-properties": ["error", ...CLOCK_AND_RANDOM_PROPERTIES],
  "no-restricted-syntax": ["error", ...WALL_CLOCK_DATE_SYNTAX],
};

export default tseslint.config(
  {
    ignores: [
      ".dependency-cruiser.cjs",
      "guardrails.cjs",
      "dist/**",
      "coverage/**",
      "node_modules/**",
      ".direnv/**",
      ".claude/**",
      "public/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  sonarjs.configs.recommended,
  prettier,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      complexity: ["error", 10],
      "sonarjs/cognitive-complexity": ["error", 15],
      "max-depth": ["error", 3],
      "max-params": ["error", 4],
      "max-lines-per-function": ["error", { max: 60, skipBlankLines: true, skipComments: true }],
      "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
      "max-classes-per-file": ["error", 1],
      "max-nested-callbacks": ["error", 3],
      eqeqeq: ["error", "always"],
      "no-console": "error",
      "no-param-reassign": "error",
      "prefer-const": "error",
      "no-magic-numbers": "off",
      "@typescript-eslint/explicit-function-return-type": ["error", { allowExpressions: true }],
      "@typescript-eslint/explicit-member-accessibility": ["error", { accessibility: "no-public" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    },
  },
  {
    files: ["src/sim/**/*.ts", "src/ai/**/*.ts", "src/shared/**/*.ts"],
    rules: {
      ...PURE_RULES,
      "no-restricted-imports": ["error", { patterns: PURE_IMPORT_PATTERNS }],
    },
  },
  {
    files: ["src/data/**/*.ts"],
    rules: {
      ...PURE_RULES,
      "no-restricted-imports": ["error", { patterns: DATA_IMPORT_PATTERNS }],
    },
  },
  {
    files: ["src/ai/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [...PURE_IMPORT_PATTERNS, ...layerGlobs(["sim"])] },
      ],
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
      "no-restricted-imports": [
        "error",
        { patterns: [`${BABYLON_PACKAGE}/*`, ...layerGlobs(["render", "ui"])] },
      ],
    },
  },
  {
    files: ["tests/**/*.ts"],
    rules: {
      "max-lines-per-function": "off",
      "max-nested-callbacks": "off",
      "sonarjs/no-duplicate-string": "off",
    },
  },
  { files: ["*.config.{js,ts}", "vite.config.ts"], ...tseslint.configs.disableTypeChecked },
);
