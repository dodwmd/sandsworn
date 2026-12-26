import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

interface Task {
  id: string;
  done: boolean;
  paths: string[];
  note: string | undefined;
}

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const TASKS_FILE = resolve(REPO_ROOT, "specs/001-first-level-vertical-slice/tasks.md");
const CHECKBOX_LINE = /^\s*[-*+]\s+\[/;
const TASK_LINE = /^- \[([ xX])\] (T\d+[a-z]?) (.*)$/;
const TRAILING_NOTE = /\(([^()]*)\)\s*$/;
const PENDING_WORD = /\bpending\b/i;
const CODE_SPAN = /`([^`]+)`/g;
const PATH_LIKE = /^[\w./-]+$/;
const FILE_EXTENSION = /\.(ts|tsx|js|json|md|html|css|glb|blend|ya?ml)$/;

function looksLikePath(span: string): boolean {
  return PATH_LIKE.test(span) && (span.includes("/") || FILE_EXTENSION.test(span));
}

function resolveBareName(span: string, previous: string | undefined): string {
  if (span.includes("/") || previous === undefined) return span;
  if (previous.endsWith("/")) return posix.join(previous, span);
  const sharesExtension = posix.extname(previous) === posix.extname(span);
  return sharesExtension ? posix.join(posix.dirname(previous), span) : span;
}

function pathsIn(text: string): string[] {
  const spans = [...text.matchAll(CODE_SPAN)].map((match) => match[1]).filter(looksLikePath);
  const resolved: string[] = [];
  for (const span of spans) resolved.push(resolveBareName(span, resolved.at(-1)));
  return resolved;
}

function parseTasks(markdown: string): Task[] {
  const tasks: Task[] = [];
  const malformed: string[] = [];
  for (const line of markdown.split("\n")) {
    const match = TASK_LINE.exec(line);
    if (match !== null) {
      const text = match[3];
      const note = TRAILING_NOTE.exec(text)?.[1];
      tasks.push({ id: match[2], done: match[1] !== " ", paths: pathsIn(text), note });
    } else if (CHECKBOX_LINE.test(line)) {
      malformed.push(line);
    }
  }
  if (malformed.length > 0) throw new Error(`Unparsed task lines: ${malformed.join(" | ")}`);
  return tasks;
}

function duplicatedIds(tasks: Task[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { id } of tasks) {
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
  }
  return [...duplicates];
}

function unnotedPartialTasks(tasks: Task[], root: string): string[] {
  return tasks
    .filter((task) => !task.done && task.paths.length > 0 && task.note === undefined)
    .filter((task) => task.paths.every((path) => existsSync(resolve(root, path))))
    .map((task) => task.id);
}

function tickedWithPendingNote(tasks: Task[]): string[] {
  return tasks
    .filter((task) => task.done && PENDING_WORD.test(task.note ?? ""))
    .map((task) => task.id);
}

function missingPaths(tasks: Task[], root: string): string[] {
  return tasks
    .filter((task) => task.done)
    .flatMap((task) =>
      task.paths.filter((path) => !existsSync(resolve(root, path))).map((p) => `${task.id} ${p}`),
    );
}

describe("path detection", () => {
  it("accepts nested and top-level files", () => {
    expect(pathsIn("`README.md` `package.json` `index.html` `src/sim/rng.ts`")).toEqual([
      "README.md",
      "package.json",
      "index.html",
      "src/sim/rng.ts",
    ]);
  });

  it("accepts directories with a slash", () => {
    expect(pathsIn("`assets/`")).toEqual(["assets/"]);
  });

  it("resolves a bare file name against the previous path's directory", () => {
    expect(pathsIn("`src/sim/orders.ts`, `avoidance.ts`")).toEqual([
      "src/sim/orders.ts",
      "src/sim/avoidance.ts",
    ]);
  });

  it("keeps root-level bare names at the root", () => {
    expect(pathsIn("`tsconfig.json`, `vite.config.ts`")).toEqual([
      "tsconfig.json",
      "vite.config.ts",
    ]);
  });

  it("keeps a root file after a nested path at the root", () => {
    expect(pathsIn("`src/x.ts`, `package.json`")).toEqual(["src/x.ts", "package.json"]);
  });

  it("resolves a bare name after a directory span into that directory", () => {
    expect(pathsIn("`assets/`, `x.md`")).toEqual(["assets/", "assets/x.md"]);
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

  it.each(["* [x] T018 a", "  - [x] T018 a", "-  [x] T018 a", "- [x]T072 a"])(
    "fails on a malformed checkbox bullet %j",
    (line) => {
      expect(() => parseTasks(line)).toThrow(/T018|T072/);
    },
  );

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
    expect(missingPaths(tasks, REPO_ROOT)).toEqual([]);
  });

  it("notes what is pending on every unticked task whose files all exist", () => {
    expect(unnotedPartialTasks(tasks, REPO_ROOT)).toEqual([]);
  });

  it("leaves no pending note on a ticked task", () => {
    expect(tickedWithPendingNote(tasks)).toEqual([]);
  });
});

describe("missingPaths", () => {
  const root = mkdtempSync(resolve(tmpdir(), "tasks-doc-"));
  mkdirSync(resolve(root, "src/sim"), { recursive: true });
  writeFileSync(resolve(root, "src/sim/present.ts"), "");
  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("reports a ticked task citing a missing file", () => {
    const tasks = parseTasks("- [x] T001 `src/sim/absent.ts`");
    expect(missingPaths(tasks, root)).toEqual(["T001 src/sim/absent.ts"]);
  });

  it("accepts a ticked task citing an existing file and its bare sibling", () => {
    const tasks = parseTasks("- [x] T001 `src/sim/present.ts`, `present.ts`");
    expect(missingPaths(tasks, root)).toEqual([]);
  });

  it("reports a bare sibling missing from the previous path's directory", () => {
    const tasks = parseTasks("- [x] T001 `src/sim/present.ts`, `other.ts`");
    expect(missingPaths(tasks, root)).toEqual(["T001 src/sim/other.ts"]);
  });

  it("ignores unticked tasks", () => {
    expect(missingPaths(parseTasks("- [ ] T001 `src/sim/absent.ts`"), root)).toEqual([]);
  });

  it("accepts an unticked task whose notes name only issues", () => {
    const tasks = parseTasks("- [ ] T001 `src/sim/absent.ts` (pending; #14)");
    expect(missingPaths(tasks, root)).toEqual([]);
    expect(unnotedPartialTasks(tasks, root)).toEqual([]);
  });

  it("reports an unticked task with every path present and no note", () => {
    const tasks = parseTasks("- [ ] T001 `src/sim/present.ts`, `present.ts`");
    expect(unnotedPartialTasks(tasks, root)).toEqual(["T001"]);
  });

  it("accepts an unticked task with every path present and a note", () => {
    const tasks = parseTasks("- [ ] T001 `src/sim/present.ts` (wiring pending)");
    expect(unnotedPartialTasks(tasks, root)).toEqual([]);
  });

  it("does not report an unticked task with a missing path", () => {
    const tasks = parseTasks("- [ ] T001 `src/sim/present.ts`, `absent.ts`");
    expect(unnotedPartialTasks(tasks, root)).toEqual([]);
  });

  it("reports a ticked task whose note says pending", () => {
    const tasks = parseTasks("- [x] T001 `src/sim/present.ts` (wiring pending)");
    expect(tickedWithPendingNote(tasks)).toEqual(["T001"]);
  });

  it("accepts a ticked task without a pending note", () => {
    const tasks = parseTasks("- [x] T001 `src/sim/present.ts` (done in #5)\n- [x] T002 plain");
    expect(tickedWithPendingNote(tasks)).toEqual([]);
  });
});
