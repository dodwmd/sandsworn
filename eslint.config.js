import js from "@eslint/js";
import tseslint from "typescript-eslint";
import sonarjs from "eslint-plugin-sonarjs";
import prettier from "eslint-config-prettier";

import guardrails from "./guardrails.cjs";

const {
  DETERMINISTIC_LAYERS,
  WORKER_LAYERS,
  WORKER_GLOBALS,
  WORKER_CLOCK_AND_RANDOM_PROPERTIES,
  NONDETERMINISTIC_GLOBALS,
  AMBIENT_SCHEDULING_GLOBALS,
  CLOCK_AND_RANDOM_PROPERTIES,
  WALL_CLOCK_DATE_SYNTAX,
  bannedImportPatterns,
  layerFiles,
  layersWithBans,
} = guardrails;

const layerImportBans = layersWithBans().map((layer) => ({
  files: layerFiles([layer]),
  rules: {
    "no-restricted-imports": ["error", { patterns: bannedImportPatterns(layer) }],
  },
}));

export default tseslint.config(
  {
    ignores: [
      ".dependency-cruiser.cjs",
      "guardrails.cjs",
      "dist/**",
      "coverage/**",
      "node_modules/**",
      ".direnv/**",
      ".claude/worktrees/**",
      ".claude/hooks/**",
      "public/**",
    ],
  },
  { linterOptions: { noInlineConfig: true } },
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
  ...layerImportBans,
  {
    files: layerFiles(DETERMINISTIC_LAYERS),
    rules: {
      "no-restricted-globals": [
        "error",
        ...NONDETERMINISTIC_GLOBALS,
        ...AMBIENT_SCHEDULING_GLOBALS,
      ],
      "no-restricted-properties": ["error", ...CLOCK_AND_RANDOM_PROPERTIES],
      "no-restricted-syntax": ["error", ...WALL_CLOCK_DATE_SYNTAX],
    },
  },
  {
    files: layerFiles(WORKER_LAYERS),
    rules: {
      "no-restricted-globals": ["error", ...WORKER_GLOBALS],
      "no-restricted-properties": ["error", ...WORKER_CLOCK_AND_RANDOM_PROPERTIES],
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
