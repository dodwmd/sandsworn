import {
  existsSync,
  mkdirSync,
  readdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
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
const STATUS_KEYWORD = /\b(done|pending)\b|#\d+/i;
const UNFINISHED_WORD = /\b(pending|deferred)\b/i;
const CODE_SPAN = /`([^`]+)`/g;
const PATH_LIKE = /^[\w./*-]+$/;
const FILE_EXTENSION = /\.(ts|tsx|js|json|md|html|css|glb|blend|ya?ml)$/;

function looksLikePath(span: string): boolean {
  return PATH_LIKE.test(span) && isPlainOrBasenameGlob(span) && hasPathShape(span);
}

function isPlainOrBasenameGlob(span: string): boolean {
  return !span.includes("**") && !posix.dirname(span).includes("*");
}

function hasPathShape(span: string): boolean {
  return span.includes("/") || FILE_EXTENSION.test(span);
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

function escapeForRegExp(text: string): string {
  return text.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

function globMatcher(basename: string): RegExp {
  return new RegExp(`^${escapeForRegExp(basename).replaceAll("*", "[^/]*")}$`);
}

function pathExists(root: string, path: string): boolean {
  if (!path.includes("*")) return existsSync(resolve(root, path));
  const directory = resolve(root, posix.dirname(path));
  if (!existsSync(directory)) return false;
  const matcher = globMatcher(posix.basename(path));
  return readdirSync(directory).some((name) => matcher.test(name));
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

function hasStatusNote(task: Task): boolean {
  return STATUS_KEYWORD.test(task.note ?? "");
}

function unnotedPartialTasks(tasks: Task[], root: string): string[] {
  return tasks
    .filter((task) => !task.done && task.paths.length > 0 && !hasStatusNote(task))
    .filter((task) => task.paths.every((path) => pathExists(root, path)))
    .map((task) => task.id);
}

function tickedWithPendingNote(tasks: Task[]): string[] {
  return tasks
    .filter((task) => task.done && UNFINISHED_WORD.test(task.note ?? ""))
    .map((task) => task.id);
}

function missingPaths(tasks: Task[], root: string): string[] {
  return tasks
    .filter((task) => task.done)
    .flatMap((task) =>
      task.paths.filter((path) => !pathExists(root, path)).map((p) => `${task.id} ${p}`),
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

  it("keeps a single-star glob", () => {
    expect(pathsIn("`tests/unit/ai-*.test.ts`")).toEqual(["tests/unit/ai-*.test.ts"]);
  });

  it("ignores globs, placeholders, identifiers and spaced code", () => {
    expect(
      pathsIn(
        "`src/**/*.ts` `src/*/rng.ts` `src/**.ts` `src/<name>.ts` `*` `Sim` `make test` `StructureDef.power`",
      ),
    ).toEqual([]);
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
  writeFileSync(resolve(root, "src/sim/other.js"), "");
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

  it.each([
    ["no note", "`src/sim/present.ts`, `present.ts`", ["T001"]],
    ["a note", "`src/sim/present.ts` (wiring pending)", []],
    ["a missing path", "`src/sim/present.ts`, `absent.ts`", []],
  ])("unticked task with %s", (_label, body, expected) => {
    expect(unnotedPartialTasks(parseTasks(`- [ ] T001 ${body}`), root)).toEqual(expected);
  });

  it("reports an unticked task whose only parenthetical is part of the description", () => {
    const tasks = parseTasks(
      "- [ ] T001 a (desc) `src/sim/present.ts`\n- [ ] T002 `src/sim/present.ts` (SC-007)",
    );
    expect(unnotedPartialTasks(tasks, root)).toEqual(["T001", "T002"]);
  });

  it("counts a note naming done, pending or an issue", () => {
    const lines = ["(wiring done)", "(pending wiring)", "(see #123)", "(Pending)"];
    const tasks = lines.map(
      (note, i) => parseTasks(`- [ ] T00${i} \`src/sim/present.ts\` ${note}`)[0],
    );
    expect(unnotedPartialTasks(tasks, root)).toEqual([]);
  });

  it("does not count a word that merely contains a keyword", () => {
    const tasks = parseTasks("- [ ] T001 `src/sim/present.ts` (undone, suspending, undone #x)");
    expect(unnotedPartialTasks(tasks, root)).toEqual(["T001"]);
  });

  it("only counts a note at the end of the line", () => {
    const tasks = parseTasks("- [ ] T001 `src/sim/present.ts` (pending) more text");
    expect(unnotedPartialTasks(tasks, root)).toEqual(["T001"]);
  });

  it("reports a ticked task whose note says deferred", () => {
    const tasks = parseTasks("- [x] T001 `src/sim/present.ts` (tests deferred)");
    expect(tickedWithPendingNote(tasks)).toEqual(["T001"]);
  });

  it("does not flag a word that merely contains pending", () => {
    const tasks = parseTasks("- [x] T001 `src/sim/present.ts` (suspending)");
    expect(tickedWithPendingNote(tasks)).toEqual([]);
  });

  it("accepts a glob citing at least one file", () => {
    const tasks = parseTasks("- [x] T001 `src/sim/pre*.ts`, `*.ts`");
    expect(missingPaths(tasks, root)).toEqual([]);
  });

  it("reports a glob citing no file", () => {
    const tasks = parseTasks("- [x] T001 `src/sim/zzz-*.ts` `src/none/*.ts`");
    expect(missingPaths(tasks, root)).toEqual(["T001 src/sim/zzz-*.ts", "T001 src/none/*.ts"]);
  });

  it("does not treat a glob dot as a wildcard", () => {
    const tasks = parseTasks("- [x] T001 `src/sim/pres.nt*.ts`");
    expect(missingPaths(tasks, root)).toEqual(["T001 src/sim/pres.nt*.ts"]);
  });

  it("anchors a glob to the whole file name", () => {
    const tasks = parseTasks("- [x] T001 `src/sim/resent*.ts` `src/sim/pre*.t` `src/sim/prese*`");
    expect(missingPaths(tasks, root)).toEqual(["T001 src/sim/resent*.ts", "T001 src/sim/pre*.t"]);
  });

  it.each(["(Deferred to #9)", "(Pending wiring)"])(
    "flags a ticked task with the capitalised note %s",
    (note) => {
      const tasks = parseTasks(`- [x] T001 \`src/sim/present.ts\` ${note}`);
      expect(tickedWithPendingNote(tasks)).toEqual(["T001"]);
    },
  );

  it("reports a ticked task whose note says pending", () => {
    const tasks = parseTasks("- [x] T001 `src/sim/present.ts` (wiring pending)");
    expect(tickedWithPendingNote(tasks)).toEqual(["T001"]);
  });

  it("accepts a ticked task without a pending note", () => {
    const tasks = parseTasks("- [x] T001 `src/sim/present.ts` (done in #5)\n- [x] T002 plain");
    expect(tickedWithPendingNote(tasks)).toEqual([]);
  });
});
