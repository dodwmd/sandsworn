import type { TestProjectInlineConfiguration } from "vitest/config";

const DEFAULT_TEST_TIMEOUT_MS = 5000;

const DOM_TESTS = ["tests/ui/**/*.test.ts", "tests/**/*.dom.test.ts"];

function nodeProject(name: string): TestProjectInlineConfiguration {
  return {
    extends: true,
    test: {
      name,
      environment: "node",
      include: [`tests/${name}/**/!(*.dom).test.ts`],
      testTimeout: DEFAULT_TEST_TIMEOUT_MS,
    },
  };
}

function uiProject(): TestProjectInlineConfiguration {
  return {
    extends: true,
    test: {
      name: "ui",
      environment: "happy-dom",
      include: DOM_TESTS,
      testTimeout: DEFAULT_TEST_TIMEOUT_MS,
    },
  };
}

export function testProjects(): TestProjectInlineConfiguration[] {
  return [
    nodeProject("unit"),
    nodeProject("data"),
    nodeProject("integration"),
    nodeProject("golden"),
    nodeProject("perf"),
    uiProject(),
  ];
}
