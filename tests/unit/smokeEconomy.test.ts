import { describe, expect, it, vi } from "vitest";
import type { Cdp } from "../smoke/cdp.ts";
import {
  MIN_COLOURS,
  POC_GLINT_GAIN,
  canvasProblem,
  economyProblems,
  gainProblem,
  parseGlint,
} from "../smoke/economy.ts";

describe("economy smoke verdicts", () => {
  it("reads the glint figure from the HUD text", () => {
    expect(parseGlint("Glint 1250")).toBe(1250);
  });

  it.each([null, undefined, "", "Available 5", "Glint ", "Glint -3", "Glint 12 extra"])(
    "reads no glint from %j",
    (text) => {
      expect(parseGlint(text)).toBeUndefined();
    },
  );

  it("passes when glint rose by the proof-of-concept amount", () => {
    expect(gainProblem(1000, 1000 + POC_GLINT_GAIN, 1000)).toEqual([]);
  });

  it("fails when glint rose by less than the proof-of-concept amount", () => {
    expect(gainProblem(1000, 1000 + POC_GLINT_GAIN - 1, 1000)).toHaveLength(1);
  });

  it("fails when glint fell", () => {
    expect(gainProblem(1000, 900, 1000)).toHaveLength(1);
  });

  it("fails when the HUD was unreadable", () => {
    expect(gainProblem(undefined, 5, 1000)).toEqual(["the HUD showed no readable glint"]);
    expect(gainProblem(5, undefined, 1000)).toEqual(["the HUD showed no readable glint"]);
  });

  it("passes a canvas with enough colours and fails a blank one", () => {
    expect(canvasProblem(MIN_COLOURS)).toEqual([]);
    expect(canvasProblem(MIN_COLOURS - 1)).toHaveLength(1);
    expect(canvasProblem(1)).toHaveLength(1);
    expect(canvasProblem(undefined)).toHaveLength(1);
  });
});

interface Fake {
  page: Cdp;
  log: string[];
}

interface Script {
  glints: (string | null)[];
  colours: number;
  workerReport?: unknown;
}

function logControl(log: string[], expression: string): void {
  const speed = /"action":"speed","value":(\d+)/.exec(expression);
  if (speed) log.push(`speed ${speed[1]}`);
  if (expression.includes("visibility")) {
    log.push(expression.includes("hidden") ? "ui hidden" : "ui restored");
  }
}

function fakePage(script: Script): Fake {
  const log: string[] = [];
  let reads = 0;
  const answer = (expression: string): unknown => {
    if (expression.includes("ui-hud-glint")) {
      log.push("read");
      reads += 1;
      return script.glints[Math.min(reads - 1, script.glints.length - 1)];
    }
    if (expression.includes("createImageBitmap")) return script.colours;
    if (expression.includes("__workerProbe")) return script.workerReport;
    logControl(log, expression);
    return undefined;
  };
  const page: Cdp = {
    send(method, params) {
      if (method === "Page.captureScreenshot") {
        log.push("screenshot");
        return Promise.resolve({ data: "" });
      }
      const { expression } = params as { expression: string };
      return Promise.resolve({ result: { value: answer(expression) } });
    },
    onEvent: vi.fn(),
    close: vi.fn(),
  };
  return { page, log };
}

const rising = ["Glint 500", "Glint 500", `Glint ${String(500 + POC_GLINT_GAIN)}`];

describe("economy smoke flow", () => {
  it("passes when the glint rises and the canvas is drawn", async () => {
    const { page } = fakePage({ glints: rising, colours: 40 });
    expect(await economyProblems(page)).toEqual([]);
  });

  it("reports a blank canvas", async () => {
    const { page } = fakePage({ glints: rising, colours: 1 });
    expect(await economyProblems(page)).toEqual([
      `the battle canvas is blank: 1 distinct colours, expected at least ${String(MIN_COLOURS)}`,
    ]);
  });

  it("raises speed to 4 before polling and restores 1 before the screenshot", async () => {
    const { page, log } = fakePage({ glints: rising, colours: 40 });
    await economyProblems(page);
    expect(log.indexOf("speed 4")).toBeGreaterThan(-1);
    expect(log.indexOf("speed 4")).toBeLessThan(log.indexOf("read", log.indexOf("read") + 1));
    expect(log.filter((entry) => entry.startsWith("speed"))).toEqual(["speed 4", "speed 1"]);
    expect(log.indexOf("speed 1")).toBeLessThan(log.indexOf("screenshot"));
  });

  it("hides the UI only while counting colours and restores it", async () => {
    const { page, log } = fakePage({ glints: rising, colours: 40 });
    await economyProblems(page);
    const shots = log.flatMap((entry, at) => (entry === "screenshot" ? [at] : []));
    expect(shots).toHaveLength(2);
    expect(log.indexOf("ui hidden")).toBeGreaterThan(shots[0]);
    expect(log.indexOf("ui hidden")).toBeLessThan(shots[1]);
    expect(log.indexOf("ui restored")).toBeGreaterThan(shots[1]);
  });

  it("reports a stalled economy with the time that passed", async () => {
    const { page } = fakePage({ glints: ["Glint 500"], colours: 40 });
    const problems = await economyProblems(page, { deadlineMs: 500 });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(
      /^no harvester delivered: glint went from 500 to 500 in \d+ ms, expected a rise of at least 100$/,
    );
    const elapsed = Number(/in (\d+) ms/.exec(problems[0])?.[1]);
    expect(elapsed).toBeGreaterThanOrEqual(500);
    expect(elapsed).toBeLessThan(900);
  });

  it("blames the worker when it stopped sending snapshots", async () => {
    const workerReport = { workers: 1, snapshots: [{ at: 100, tick: 1, entities: 5 }], now: 9000 };
    const { page } = fakePage({ glints: ["Glint 500"], colours: 40, workerReport });
    expect(await economyProblems(page, { deadlineMs: 300 })).toEqual([
      "the sim worker stopped sending snapshots, so no harvester could deliver",
    ]);
  });

  it("returns at once when the starting glint is unreadable", async () => {
    const { page, log } = fakePage({ glints: [null], colours: 40 });
    expect(await economyProblems(page)).toEqual(["the HUD showed no readable glint"]);
    expect(log.filter((entry) => entry === "read")).toHaveLength(1);
  });
});
