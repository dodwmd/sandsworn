// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { showFactionSelect, type FactionCard } from "../../src/ui/faction-select";
import { showBriefing, showDebrief, showTitle, type StoryBeat } from "../../src/ui/screens";

const beat: StoryBeat = { title: "T1", paragraphs: ["p1", "p2"], speaker: "S1" };
const factions: FactionCard[] = [
  { id: "a", name: "Alpha", description: "d-a", playStyle: "ps-a", color: "#ff0000" },
  { id: "b", name: "Beta", description: "d-b", playStyle: "ps-b", color: "#00ff00" },
];

let root: HTMLElement;

beforeEach(() => {
  root = document.createElement("div");
  root.textContent = "stale";
});

function clickButton(index = 0): void {
  root.querySelectorAll("button")[index].click();
}

describe("title", () => {
  it("renders and calls onStart", () => {
    const onStart = vi.fn();
    showTitle(root, onStart);
    expect(root.textContent).not.toContain("stale");
    clickButton();
    expect(onStart).toHaveBeenCalledOnce();
  });

  it("dispose removes the screen", () => {
    showTitle(root, vi.fn())();
    expect(root.children).toHaveLength(0);
  });
});

describe("briefing and debrief", () => {
  it("renders title, speaker and paragraphs", () => {
    showBriefing(root, beat, vi.fn());
    expect(root.querySelector("h1")?.textContent).toBe("T1");
    expect(root.querySelector(".ui-speaker")?.textContent).toBe("S1");
    expect(root.querySelectorAll(".ui-text")).toHaveLength(2);
  });

  it("omits the speaker when absent", () => {
    showBriefing(root, { title: "T", paragraphs: [] }, vi.fn());
    expect(root.querySelector(".ui-speaker")).toBeNull();
  });

  it("calls onContinue", () => {
    const onContinue = vi.fn();
    showBriefing(root, beat, onContinue);
    clickButton();
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("debrief shows the outcome and continues", () => {
    const onContinue = vi.fn();
    showDebrief(root, beat, "won", onContinue);
    expect(root.querySelector(".ui-outcome")?.textContent).toBe("won");
    clickButton();
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("escapes markup in text", () => {
    showBriefing(root, { title: "<b>x</b>", paragraphs: ["<i>y</i>"] }, vi.fn());
    expect(root.querySelector("b")).toBeNull();
    expect(root.querySelector("h1")?.textContent).toBe("<b>x</b>");
  });

  it("dispose removes the screen", () => {
    showDebrief(root, beat, "lost", vi.fn())();
    expect(root.children).toHaveLength(0);
  });
});

describe("faction select", () => {
  it("renders one card per faction and picks by id", () => {
    const onPick = vi.fn();
    showFactionSelect(root, factions, onPick);
    expect(root.querySelectorAll(".ui-card")).toHaveLength(2);
    clickButton(1);
    expect(onPick).toHaveBeenCalledWith("b");
  });

  it("shows a message for an empty list", () => {
    showFactionSelect(root, [], vi.fn());
    expect(root.querySelector(".ui-empty")).not.toBeNull();
    expect(root.querySelectorAll("button")).toHaveLength(0);
  });

  it("dispose removes the screen", () => {
    showFactionSelect(root, factions, vi.fn())();
    expect(root.children).toHaveLength(0);
  });
});
