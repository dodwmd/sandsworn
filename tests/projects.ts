import type { TestProjectInlineConfiguration } from "vitest/config";

const DEFAULT_TEST_TIMEOUT_MS = 5000;

const NODE_TEST_DIRECTORIES = "{unit,data,integration,golden,perf}";
const NODE_TESTS = [`tests/${NODE_TEST_DIRECTORIES}/**/!(*.dom).test.ts`, "tests/!(*.dom).test.ts"];
const DOM_TESTS = ["tests/ui/**/*.test.ts", "tests/**/*.dom.test.ts"];

function project(
  name: string,
  environment: "node" | "happy-dom",
  include: string[],
): TestProjectInlineConfiguration {
  return {
    extends: true,
    test: { name, environment, include, testTimeout: DEFAULT_TEST_TIMEOUT_MS },
  };
}

export function testProjects(): TestProjectInlineConfiguration[] {
  return [project("node", "node", NODE_TESTS), project("ui", "happy-dom", DOM_TESTS)];
}
