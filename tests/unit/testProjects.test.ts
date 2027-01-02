import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { testProjects } from "../projects";
import { type Claims, projectsClaimingTestFiles } from "./support/vitestClaims";

const REPO_ROOT = resolve(__dirname, "../..");
const THIS_FILE = "tests/unit/testProjects.test.ts";
const ENVIRONMENT_PRAGMA = "@vitest-environment";

const tsFilesUnderTests = (): string[] =>
  readdirSync(resolve(REPO_ROOT, "tests"), { recursive: true, encoding: "utf8" })
    .map((file) => `tests/${file.replaceAll("\\", "/")}`)
    .filter((file) => file.endsWith(".ts"));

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

const CLAIM_HELP =
  "name the file *.dom.test.ts or put it under tests/ui to run it in happy-dom, or put it under " +
  "tests/{unit,data,integration,golden,perf} without '.dom' in its name to run it in node; " +
  "see tests/projects.ts";

const testFiles = (): string[] => tsFilesUnderTests().filter((file) => file.endsWith(".test.ts"));

let claims: Claims;

beforeAll(async () => {
  claims = await projectsClaimingTestFiles(REPO_ROOT);
});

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
    const misclaimed = testFiles().filter((file) => claims.get(file)?.length !== 1);
    expect(misclaimed, `no project, or several, claim these files: ${CLAIM_HELP}`).toEqual([]);
  });

  it("runs *.dom.test.ts and tests/ui files in the ui project only", () => {
    const domFiles = testFiles().filter(
      (file) => file.endsWith(".dom.test.ts") || file.startsWith("tests/ui/"),
    );
    expect(domFiles.length).toBeGreaterThan(0);
    expect(domFiles.filter((file) => claims.get(file)?.join() !== "ui")).toEqual([]);
  });

  it("selects happy-dom by project, not by an environment pragma", () => {
    const pragmaFiles = tsFilesUnderTests()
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
