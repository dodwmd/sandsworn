import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

interface Task {
  id: string;
  done: boolean;
  paths: string[];
}

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const TASKS_FILE = resolve(REPO_ROOT, "specs/001-first-level-vertical-slice/tasks.md");
const TASK_LINE = /^- \[([ xX])\] (T\d+[a-z]?) (.*)$/;
const CODE_SPAN = /`([^`]+)`/g;
const PATH_LIKE = /^[\w./-]+$/;
const FILE_EXTENSION = /\.(ts|tsx|js|json|md|html|css|glb|blend|ya?ml)$/;

export function looksLikePath(span: string): boolean {
  return PATH_LIKE.test(span) && (span.includes("/") || FILE_EXTENSION.test(span));
}

export function pathsIn(text: string): string[] {
  return [...text.matchAll(CODE_SPAN)].map((match) => match[1]).filter(looksLikePath);
}

export function parseTasks(markdown: string): Task[] {
  const tasks: Task[] = [];
  const malformed: string[] = [];
  for (const line of markdown.split("\n")) {
    const match = TASK_LINE.exec(line);
    if (match !== null) {
      tasks.push({ id: match[2], done: match[1] !== " ", paths: pathsIn(match[3]) });
    } else if (line.startsWith("- [")) {
      malformed.push(line);
    }
  }
  if (malformed.length > 0) throw new Error(`Unparsed task lines: ${malformed.join(" | ")}`);
  return tasks;
}

export function duplicatedIds(tasks: Task[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { id } of tasks) {
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
  }
  return [...duplicates];
}

describe("path detection", () => {
  it("accepts nested and top-level files", () => {
    expect(pathsIn("`src/sim/rng.ts` `README.md` `package.json` `index.html`")).toEqual([
      "src/sim/rng.ts",
      "README.md",
      "package.json",
      "index.html",
    ]);
  });

  it("accepts directories with a slash", () => {
    expect(pathsIn("`assets/`")).toEqual(["assets/"]);
  });

  it("ignores globs, placeholders, identifiers and spaced code", () => {
    expect(pathsIn("`src/**/*.ts` `src/<name>.ts` `Sim` `make test` `StructureDef.power`")).toEqual(
      [],
    );
  });
});

describe("task parsing", () => {
  it("accepts upper and lower case ticks", () => {
    const tasks = parseTasks("- [X] T001 a\n- [x] T002 b\n- [ ] T003 c");
    expect(tasks.map((task) => task.done)).toEqual([true, true, false]);
  });

  it("fails on a checkbox line that is not a task", () => {
    expect(() => parseTasks("- [x] T001 ok\n- [x] bad line")).toThrow("bad line");
  });

  it("reports duplicated ids by name", () => {
    const tasks = parseTasks("- [ ] T001 a\n- [ ] T002 b\n- [ ] T001 c");
    expect(duplicatedIds(tasks)).toEqual(["T001"]);
  });
});

describe("tasks.md", () => {
  const tasks = parseTasks(readFileSync(TASKS_FILE, "utf8"));

  it("lists tasks", () => {
    expect(tasks.length).toBeGreaterThan(0);
  });

  it("has unique task ids", () => {
    expect(duplicatedIds(tasks)).toEqual([]);
  });

  it("only ticks tasks whose referenced files exist", () => {
    const missing = tasks
      .filter((task) => task.done)
      .flatMap((task) =>
        task.paths
          .filter((path) => !existsSync(resolve(REPO_ROOT, path)))
          .map((p) => `${task.id} ${p}`),
      );
    expect(missing).toEqual([]);
  });
});
