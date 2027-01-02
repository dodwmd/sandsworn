import { beforeAll, describe, expect, it } from "vitest";
import { lintPurity, warmUpPurityLint } from "./support/purityLint";

beforeAll(warmUpPurityLint);

const DIRECTIVE_WORD = ["eslint", "disable"].join("-");

const INLINE_CONFIGS = {
  "a rule override comment": '/* eslint no-restricted-globals: "off" */\n',
  "a disable block comment": `/* ${DIRECTIVE_WORD} no-restricted-globals */\n`,
  "a disable-next-line comment": `// ${DIRECTIVE_WORD}-next-line no-restricted-globals\n`,
};

const PROBE = "export const probe = document;\n";

describe("inline ESLint configuration", () => {
  it("leaves the banned global reported without any comment", async () => {
    const messages = await lintPurity(PROBE, "src/sim/inlineProbe.ts");
    expect(messages.map((message) => message.ruleId)).toEqual(["no-restricted-globals"]);
  });

  it.each(Object.entries(INLINE_CONFIGS))(
    "cannot silence a rule with %s",
    async (_name, comment) => {
      const messages = await lintPurity(`${comment}${PROBE}`, "src/sim/inlineProbe.ts");
      expect(messages.map((message) => message.ruleId)).toContain("no-restricted-globals");
    },
  );

  it.each(Object.entries(INLINE_CONFIGS))(
    "reports %s as a warning that --max-warnings 0 fails",
    async (_name, comment) => {
      const messages = await lintPurity(`${comment}${PROBE}`, "src/sim/inlineProbe.ts");
      const inline = messages.filter((message) => message.ruleId === null);
      expect(inline.length).toBeGreaterThan(0);
      expect(inline.every((message) => message.severity === 1)).toBe(true);
    },
  );
});
