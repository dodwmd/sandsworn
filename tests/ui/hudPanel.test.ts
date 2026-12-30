// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  mountHudPanel,
  type HudPanel,
  type HudQueueView,
  type HudView,
} from "../../src/ui/hudPanel";

let root: HTMLElement;
let panel: HudPanel;
const onCancel = vi.fn();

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
  onCancel.mockReset();
  root = document.createElement("div");
  document.body.append(root);
  panel = mountHudPanel(root, onCancel);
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
    const rows = [...root.querySelectorAll(".ui-hud-queue li")].map(
      (row) => row.firstChild?.textContent,
    );
    expect(rows).toEqual(["Skiff 25%", "Foundry ready"]);
  });

  it("reuses queue rows between records and drops finished ones", () => {
    const entry = { id: 1, name: "Skiff", progress: 0.1, ready: false };
    panel.update(view({ queue: [entry] }));
    const row = root.querySelector(".ui-hud-queue li");
    panel.update(view({ queue: [{ ...entry, progress: 0.5 }] }));
    expect(root.querySelector(".ui-hud-queue li")).toBe(row);
    expect(row?.firstChild?.textContent).toBe("Skiff 50%");
    panel.update(view());
    expect(root.querySelectorAll(".ui-hud-queue li")).toHaveLength(0);
  });

  it("is a labelled region and renders names as text", () => {
    panel.update(view({ queue: [{ id: 1, name: "<b>x</b>", progress: 0, ready: false }] }));
    expect(root.querySelector("section")?.getAttribute("aria-label")).toBe("Battle status");
    expect(root.querySelectorAll("b")).toHaveLength(0);
  });

  it("rounds progress down so an unfinished item never reads 100%", () => {
    panel.update(view({ queue: [{ id: 1, name: "Skiff", progress: 0.996, ready: false }] }));
    expect(text(".ui-hud-entry-label")).toBe("Skiff 99%");
  });

  it("writes nothing to the DOM when a record repeats", () => {
    const queue = [{ id: 1, name: "Skiff", progress: 0.5, ready: false }];
    panel.update(view({ queue }));
    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((batch) => changes.push(...batch));
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    panel.update(view({ queue }));
    changes.push(...observer.takeRecords());
    expect(changes).toHaveLength(0);
  });

  it("flags more queue entries below when the queue region overflows", () => {
    const queue = root.querySelector(".ui-hud-queue");
    if (!queue) throw new Error("no queue");
    Object.defineProperty(queue, "scrollHeight", { value: 400 });
    Object.defineProperty(queue, "clientHeight", { value: 100 });
    panel.update(view({ queue: [{ id: 1, name: "Skiff", progress: 0.1, ready: false }] }));
    expect(queue.hasAttribute("data-more-below")).toBe(true);
  });

  it("stops following the queue scroll after dispose", () => {
    const queue = root.querySelector(".ui-hud-queue");
    if (!queue) throw new Error("no queue");
    Object.defineProperty(queue, "scrollHeight", { value: 400 });
    Object.defineProperty(queue, "clientHeight", { value: 100 });
    panel.dispose();
    queue.dispatchEvent(new Event("scroll"));
    expect(queue.hasAttribute("data-more-below")).toBe(false);
    panel = mountHudPanel(root, onCancel);
  });

  it("gives a removed and re-added entry a new row", () => {
    const entry = { id: 1, name: "Skiff", progress: 0.1, ready: false };
    panel.update(view({ queue: [entry] }));
    const first = root.querySelector(".ui-hud-queue li");
    panel.update(view());
    panel.update(view({ queue: [entry] }));
    expect(root.querySelector(".ui-hud-queue li")).not.toBe(first);
  });

  it("inserts and reorders rows mid-list", () => {
    const entry = (id: number, name: string): HudQueueView => ({
      id,
      name,
      progress: 0.1,
      ready: false,
    });
    panel.update(view({ queue: [entry(1, "A"), entry(3, "C")] }));
    panel.update(view({ queue: [entry(1, "A"), entry(2, "B"), entry(3, "C")] }));
    const names = (): (string | null | undefined)[] =>
      [...root.querySelectorAll(".ui-hud-queue li")].map((row) => row.firstChild?.textContent);
    expect(names()).toEqual(["A 10%", "B 10%", "C 10%"]);
    panel.update(view({ queue: [entry(3, "C"), entry(1, "A"), entry(2, "B")] }));
    expect(names()).toEqual(["C 10%", "A 10%", "B 10%"]);
  });

  it("stays hidden until the first record and hides an empty queue", () => {
    expect(root.querySelector<HTMLElement>(".ui-hud")?.hidden).toBe(true);
    panel.update(view());
    expect(root.querySelector<HTMLElement>(".ui-hud")?.hidden).toBe(false);
    expect(root.querySelector<HTMLElement>(".ui-hud-queue")?.hidden).toBe(true);
  });

  it("emits the entry id when its cancel button is clicked", () => {
    const entry = (id: number): HudQueueView => ({ id, name: "Skiff", progress: 0, ready: false });
    panel.update(view({ queue: [entry(4), entry(9)] }));
    const cancels = root.querySelectorAll<HTMLButtonElement>(".ui-hud-queue button");
    expect(cancels[1].getAttribute("aria-label")).toBe("Cancel Skiff");
    cancels[1].click();
    expect(onCancel).toHaveBeenCalledExactlyOnceWith(9);
  });

  it("shows a notice, hides it when cleared, and writes nothing when it repeats", () => {
    panel.update(view());
    const notice = root.querySelector<HTMLElement>(".ui-hud-notice");
    expect(notice?.hidden).toBe(true);
    panel.notify("Queue is full");
    expect(notice?.textContent).toBe("Queue is full");
    expect(notice?.hidden).toBe(false);
    panel.notify("");
    expect(notice?.hidden).toBe(true);
  });

  it("shows guidance apart from the notice, hides it when cleared and writes nothing when it repeats", () => {
    panel.update(view());
    const hint = root.querySelector<HTMLElement>(".ui-hud-hint");
    const notice = root.querySelector<HTMLElement>(".ui-hud-notice");
    expect(hint?.hidden).toBe(true);
    panel.hint("Right-click glint");
    expect(hint?.textContent).toBe("Right-click glint");
    expect(hint?.hidden).toBe(false);
    expect(notice?.hidden).toBe(true);
    panel.notify("Queue is full");
    expect(hint?.textContent).toBe("Right-click glint");
    panel.hint("");
    expect(hint?.hidden).toBe(true);
    expect(notice?.textContent).toBe("Queue is full");
  });

  it("leaves no DOM after dispose", () => {
    panel.dispose();
    expect(root.children).toHaveLength(0);
  });
});
