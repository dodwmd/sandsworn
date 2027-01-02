import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { testProjects } from "../projects";

const REPO_ROOT = resolve(__dirname, "../..");
const THIS_FILE = "tests/unit/testProjects.test.ts";
const ENVIRONMENT_PRAGMA = "@vitest-environment";

const inRepo = (patterns: string[]): string[] =>
  globSync(patterns, { cwd: REPO_ROOT }).map((file) => file.replaceAll("\\", "/"));

const projectOptions = (): {
  name?: unknown;
  environment?: string;
  testTimeout?: number;
  include: string[];
}[] =>
  testProjects().map((project) => ({
    name: project.test?.name,
    environment: project.test?.environment,
    testTimeout: project.test?.testTimeout,
    include: project.test?.include ?? [],
  }));

const filesByProject = new Map(
  projectOptions().map((project) => [project.name, new Set(inRepo(project.include))]),
);

const claimingProjects = (file: string): unknown[] =>
  [...filesByProject].filter(([, files]) => files.has(file)).map(([name]) => name);

describe("vitest projects", () => {
  it("runs ui in happy-dom and everything else in node", () => {
    const environments = projectOptions().map(({ name, environment }) => [name, environment]);
    expect(environments).toEqual([
      ["node", "node"],
      ["ui", "happy-dom"],
    ]);
  });

  it("keeps every project at the 5 second default timeout", () => {
    const timeouts = new Set(projectOptions().map((options) => options.testTimeout));
    expect([...timeouts]).toEqual([5000]);
  });

  it("inherits the root test options in every project", () => {
    expect(testProjects().map((project) => "extends" in project && project.extends)).toEqual([
      true,
      true,
    ]);
  });

  it("claims every test file in exactly one project", () => {
    const unclaimedOrShared = inRepo(["tests/**/*.test.ts"]).filter(
      (file) => claimingProjects(file).length !== 1,
    );
    expect(
      unclaimedOrShared,
      "each test file must match the include globs of exactly one project in tests/projects.ts",
    ).toEqual([]);
  });

  it("runs *.dom.test.ts and tests/ui files in the ui project only", () => {
    const files = inRepo(["tests/**/*.dom.test.ts", "tests/ui/**/*.test.ts"]);
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((file) => claimingProjects(file).join() !== "ui")).toEqual([]);
  });

  it("selects happy-dom by project, not by an environment pragma", () => {
    const pragmaFiles = inRepo(["tests/**/*.ts"])
      .filter((file) => file !== THIS_FILE)
      .filter((file) =>
        readFileSync(resolve(REPO_ROOT, file), "utf8").includes(ENVIRONMENT_PRAGMA),
      );
    expect(
      pragmaFiles,
      "remove the environment pragma; a test that needs the DOM is named *.dom.test.ts or lives under tests/ui",
    ).toEqual([]);
  });
});
