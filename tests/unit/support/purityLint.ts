import { Linter } from "eslint";
import tseslint from "typescript-eslint";
import { purityConfigs } from "../../../eslint.purity.js";

const linter = new Linter({ configType: "flat" });

const config: Linter.Config[] = [
  { files: ["**/*.ts"], languageOptions: { parser: tseslint.parser as Linter.Parser } },
  ...(purityConfigs as Linter.Config[]),
];

export const lintPurity = (snippet: string, filePath: string): Linter.LintMessage[] =>
  linter.verify(snippet, config, { filename: filePath });
