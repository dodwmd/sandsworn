// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { showFactionSelect, type FactionCard } from "../../src/ui/faction-select";
import { showBriefing, showDebrief, showTitle, type StoryBeat } from "../../src/ui/screens";

const beat: StoryBeat = { title: "T1", paragraphs: ["p1", "p2"], speaker: "S1" };
const factions: FactionCard[] = [
  { id: "a", name: "Alpha", description: "d-a", playStyle: "ps-a", color: "#ff0000" },
  { id: "b", name: "Beta", description: "d-b", playStyle: "ps-b", color: "#00ff00" },
  { id: "c", name: "<b>Gamma</b>", description: "d-c", playStyle: "ps-c", color: "#0000ff" },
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
    expect(root.querySelectorAll(".ui-card")).toHaveLength(3);
    clickButton(1);
    expect(onPick).toHaveBeenCalledWith("b");
  });

  it("renders name, description and play style from each faction", () => {
    showFactionSelect(root, factions, vi.fn());
    const card = root.querySelectorAll<HTMLElement>(".ui-card")[0];
    expect(card.querySelector(".ui-card-name")?.textContent).toBe("Alpha");
    expect(card.querySelector(".ui-text")?.textContent).toBe("d-a");
    expect(card.querySelector(".ui-playstyle")?.textContent).toBe("ps-a");
  });

  it("takes the card border colour from the faction", () => {
    showFactionSelect(root, factions, vi.fn());
    const cards = root.querySelectorAll<HTMLElement>(".ui-card");
    expect(cards[0].style.borderColor).toBe("#ff0000");
    expect(cards[1].style.borderColor).toBe("#00ff00");
  });

  it("does not turn markup in a faction name into HTML", () => {
    showFactionSelect(root, factions, vi.fn());
    expect(root.querySelector("b")).toBeNull();
    expect(root.querySelectorAll(".ui-card-name")[2].textContent).toBe("<b>Gamma</b>");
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

describe("dispose", () => {
  it("leaves a newer screen on the same root intact", () => {
    const disposeTitle = showTitle(root, vi.fn());
    showBriefing(root, beat, vi.fn());
    disposeTitle();
    expect(root.querySelector("h1")?.textContent).toBe("T1");
  });

  it("is safe to call twice", () => {
    const dispose = showTitle(root, vi.fn());
    dispose();
    expect(() => {
      dispose();
    }).not.toThrow();
    expect(root.children).toHaveLength(0);
  });
});
