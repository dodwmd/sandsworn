import { ESLint, type Linter } from "eslint";

const untypedParser = {
  languageOptions: { parserOptions: { projectService: false, project: null } },
};

const eslint = new ESLint({
  overrideConfig: untypedParser,
  ruleFilter: ({ ruleId }) => ruleId.startsWith("no-restricted"),
});

export const lintPurity = async (
  snippet: string,
  filePath: string,
): Promise<Linter.LintMessage[]> => {
  const results = await eslint.lintText(snippet, { filePath });
  return results.flatMap((result) => result.messages);
};

export const warmUpPurityLint = async (): Promise<void> => {
  await lintPurity("export {};\n", "src/shared/warmUp.ts");
};
