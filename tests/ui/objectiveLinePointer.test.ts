// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { mountObjectiveLine } from "../../src/ui/objectiveLine";

const indexHtml = readFileSync("index.html", "utf8");
const lineCss = readFileSync("src/ui/objectiveLine.css", "utf8");
const laneCss = readFileSync("src/ui/ui.css", "utf8");

function pageStyle(): string {
  const match = /<style>([\s\S]*?)<\/style>/.exec(indexHtml);
  if (!match) throw new Error("index.html has no style block");
  return match[1];
}

afterEach(() => {
  document.head.replaceChildren();
  document.body.replaceChildren();
});

describe("objective box pointer events", () => {
  it("the real page rule gives direct children of #ui pointer events", () => {
    expect(pageStyle()).toMatch(/#ui > \*\s*{\s*pointer-events: auto;/);
  });

  it("the lane rule outranks it so clicks and drags reach the battlefield", () => {
    const style = document.createElement("style");
    style.textContent = `${pageStyle()}\n${laneCss}\n${lineCss}`;
    document.head.append(style);
    const ui = document.createElement("div");
    ui.id = "ui";
    document.body.append(ui);
    mountObjectiveLine(ui);
    const box = ui.querySelector(".ui-objective-box");
    expect(box).not.toBeNull();
    const lane = box?.parentElement;
    expect(lane?.className).toBe("ui-lane");
    if (box && lane) {
      expect(getComputedStyle(lane).pointerEvents).toBe("none");
      expect(getComputedStyle(box).pointerEvents).toBe("none");
    }
  });
});
