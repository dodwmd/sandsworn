import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { testProjects } from "../projects";

const TESTS_ROOT = resolve(__dirname, "..");
const ENVIRONMENT_PRAGMA = "@vitest-" + "environment";

const sourceFilesUnder = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
    .map((entry) => join(entry.parentPath, entry.name));

const projectOptions = (): { name?: unknown; environment?: string; testTimeout?: number }[] =>
  testProjects().map((project) => ({
    name: project.test?.name,
    environment: project.test?.environment,
    testTimeout: project.test?.testTimeout,
  }));

describe("vitest projects", () => {
  it("runs ui in happy-dom and every other project in node", () => {
    const environments = projectOptions().map(({ name, environment }) => [name, environment]);
    expect(environments).toEqual([
      ["unit", "node"],
      ["data", "node"],
      ["integration", "node"],
      ["golden", "node"],
      ["perf", "node"],
      ["ui", "happy-dom"],
    ]);
  });

  it("keeps every project at the 5 second default timeout", () => {
    const timeouts = new Set(projectOptions().map((options) => options.testTimeout));
    expect([...timeouts]).toEqual([5000]);
  });

  it("selects happy-dom by project, not by a per-file pragma", () => {
    const pragmaFiles = sourceFilesUnder(TESTS_ROOT).filter((file) =>
      readFileSync(file, "utf8").includes(ENVIRONMENT_PRAGMA),
    );
    expect(pragmaFiles).toEqual([]);
  });
});
