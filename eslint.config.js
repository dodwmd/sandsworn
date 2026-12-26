import js from "@eslint/js";
import tseslint from "typescript-eslint";
import sonarjs from "eslint-plugin-sonarjs";
import prettier from "eslint-config-prettier";

const PURE_IMPORT_PATTERNS = ["@babylonjs/*", "**/render/*", "**/ui/*", "**/game/*", "**/worker/*"];

export default tseslint.config(
  {
    ignores: [
      ".dependency-cruiser.cjs",
      "dist/**",
      "coverage/**",
      "node_modules/**",
      ".direnv/**",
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
  {
    files: ["src/worker/**/*.ts"],
    rules: {
      "no-restricted-globals": ["error", "window", "document", "localStorage"],
      "no-restricted-imports": ["error", { patterns: ["@babylonjs/*", "**/render/*", "**/ui/*"] }],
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
