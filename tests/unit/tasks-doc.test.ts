import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface Task {
  id: string;
  done: boolean;
  paths: string[];
}

const TASKS_FILE = "specs/001-first-level-vertical-slice/tasks.md";
const TASK_LINE = /^- \[([ x])\] (T\d+[a-z]?) (.*)$/;
const CODE_SPAN = /`([^`]+)`/g;

function pathsIn(text: string): string[] {
  return [...text.matchAll(CODE_SPAN)]
    .map((match) => match[1])
    .filter((span) => /^(src|tests|assets|specs)\/[\w./-]+$/.test(span));
}

function parseTasks(): Task[] {
  const tasks: Task[] = [];
  for (const line of readFileSync(TASKS_FILE, "utf8").split("\n")) {
    const match = TASK_LINE.exec(line);
    if (match === null) continue;
    tasks.push({ id: match[2], done: match[1] === "x", paths: pathsIn(match[3]) });
  }
  return tasks;
}

describe("tasks.md", () => {
  const tasks = parseTasks();

  it("lists tasks", () => {
    expect(tasks.length).toBeGreaterThan(0);
  });

  it("has unique task ids", () => {
    const ids = tasks.map((task) => task.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("only ticks tasks whose referenced files exist", () => {
    const missing = tasks
      .filter((task) => task.done)
      .flatMap((task) =>
        task.paths.filter((path) => !existsSync(path)).map((p) => `${task.id} ${p}`),
      );
    expect(missing).toEqual([]);
  });
});
