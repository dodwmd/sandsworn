// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mountHudPanel, type HudPanel, type HudView } from "../../src/ui/hudPanel";

let root: HTMLElement;
let panel: HudPanel;

function view(overrides: Partial<HudView> = {}): HudView {
  return {
    supplies: 1200,
    committed: 300,
    powerProduced: 100,
    powerUsed: 40,
    queue: [],
    ...overrides,
  };
}

const text = (selector: string): string => root.querySelector(selector)?.textContent ?? "";

beforeEach(() => {
  root = document.createElement("div");
  document.body.append(root);
  panel = mountHudPanel(root);
});

afterEach(() => {
  panel.dispose();
  document.body.replaceChildren();
});

describe("hud panel", () => {
  it("shows glint, what is available after commitments, and power", () => {
    panel.update(view());
    expect(text(".ui-hud-glint")).toBe("Glint 1200");
    expect(text(".ui-hud-available")).toBe("Available 900");
    expect(text(".ui-power")).toBe("Power 40 / 100");
  });

  it("ticks the glint readout up as new records arrive", () => {
    panel.update(view({ supplies: 1200 }));
    panel.update(view({ supplies: 1275 }));
    expect(text(".ui-hud-glint")).toBe("Glint 1275");
  });

  it("flags low power in text and style", () => {
    panel.update(view({ powerUsed: 150 }));
    expect(text(".ui-power")).toBe("Power 150 / 100 (low)");
    expect(root.querySelector(".ui-power")?.classList.contains("ui-low-power")).toBe(true);
    panel.update(view());
    expect(root.querySelector(".ui-power")?.classList.contains("ui-low-power")).toBe(false);
  });

  it("is not low when power used equals power produced", () => {
    panel.update(view({ powerUsed: 100, powerProduced: 100 }));
    expect(text(".ui-power")).toBe("Power 100 / 100");
  });

  it("lists the queue with progress and ready state", () => {
    panel.update(
      view({
        queue: [
          { id: 1, name: "Skiff", progress: 0.25, ready: false },
          { id: 2, name: "Foundry", progress: 1, ready: true },
        ],
      }),
    );
    const rows = [...root.querySelectorAll(".ui-hud-queue li")].map((row) => row.textContent);
    expect(rows).toEqual(["Skiff 25%", "Foundry ready"]);
  });

  it("reuses queue rows between records and drops finished ones", () => {
    const entry = { id: 1, name: "Skiff", progress: 0.1, ready: false };
    panel.update(view({ queue: [entry] }));
    const row = root.querySelector(".ui-hud-queue li");
    panel.update(view({ queue: [{ ...entry, progress: 0.5 }] }));
    expect(root.querySelector(".ui-hud-queue li")).toBe(row);
    expect(row?.textContent).toBe("Skiff 50%");
    panel.update(view());
    expect(root.querySelectorAll(".ui-hud-queue li")).toHaveLength(0);
  });

  it("is a labelled region and renders names as text", () => {
    panel.update(view({ queue: [{ id: 1, name: "<b>x</b>", progress: 0, ready: false }] }));
    expect(root.querySelector("section")?.getAttribute("aria-label")).toBe("Battle status");
    expect(root.querySelectorAll("b")).toHaveLength(0);
  });

  it("leaves no DOM after dispose", () => {
    panel.dispose();
    expect(root.children).toHaveLength(0);
  });
});
