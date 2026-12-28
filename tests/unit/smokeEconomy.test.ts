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

function fakePage(glints: (string | null)[], colours: number): Cdp {
  let reads = 0;
  return {
    send(method, params) {
      if (method === "Page.captureScreenshot") return Promise.resolve({ data: "" });
      const { expression } = params as { expression: string };
      if (expression.includes("ui-hud-glint")) {
        const text = glints[Math.min(reads, glints.length - 1)];
        reads += 1;
        return Promise.resolve({ result: { value: text } });
      }
      if (expression.includes("countColours") || expression.includes("createImageBitmap")) {
        return Promise.resolve({ result: { value: colours } });
      }
      return Promise.resolve({ result: { value: undefined } });
    },
    onEvent: vi.fn(),
    close: vi.fn(),
  };
}

describe("economy smoke flow", () => {
  it("passes when the glint rises and the canvas is drawn", async () => {
    const page = fakePage(["Glint 500", "Glint 500", `Glint ${String(500 + POC_GLINT_GAIN)}`], 40);
    expect(await economyProblems(page)).toEqual([]);
  });

  it("reports a blank canvas", async () => {
    const page = fakePage(["Glint 500", `Glint ${String(500 + POC_GLINT_GAIN)}`], 1);
    expect(await economyProblems(page)).toEqual([
      `the battle canvas is blank: 1 distinct colours, expected at least ${String(MIN_COLOURS)}`,
    ]);
  });

  it("reports a stalled economy once the deadline passes", async () => {
    const page = fakePage(["Glint 500"], 40);
    const problems = await economyProblems(page, { deadlineMs: 500 });
    expect(problems).toEqual([
      "no harvester delivered: glint went from 500 to 500 in 500 ms, expected a rise of at least 100",
    ]);
  });
});
