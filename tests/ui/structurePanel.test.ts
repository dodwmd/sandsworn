// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  mountStructurePanel,
  structureLines,
  type StructurePanel,
  type StructurePanelView,
} from "../../src/ui/structurePanel";

const view: StructurePanelView = {
  name: "Barracks",
  hp: 120,
  maxHp: 300,
  units: [],
  queue: [],
  queueLimit: 5,
  refund: 75,
  repair: "off",
};

const trooper = { id: "trooper", name: "Trooper", cost: 100, queued: 0 };
const medic = { id: "medic", name: "Medic", cost: 150, queued: 1, progress: 0.5 };

let root: HTMLElement;
let panel: StructurePanel;
const actions = {
  onSell: vi.fn(),
  onRepair: vi.fn(),
  onQueue: vi.fn(),
  onCancel: vi.fn(),
  onClearRally: vi.fn(),
};

beforeEach(() => {
  vi.resetAllMocks();
  root = document.createElement("div");
  document.body.append(root);
  panel = mountStructurePanel(root, actions);
});

afterEach(() => {
  panel.dispose();
  document.body.replaceChildren();
});

const section = (): HTMLElement | null => root.querySelector(".ui-structure");
const sellButton = (): HTMLButtonElement | null =>
  root.querySelector<HTMLButtonElement>(".ui-structure-sell");
const unitList = (): HTMLElement | null => root.querySelector(".ui-structure-units");
const unitButtons = (): HTMLButtonElement[] => [
  ...root.querySelectorAll<HTMLButtonElement>(".ui-structure-units button"),
];
const queueList = (): HTMLElement | null => root.querySelector(".ui-structure-queue");
const cancelButtons = (): HTMLButtonElement[] => [
  ...root.querySelectorAll<HTMLButtonElement>(".ui-structure-queue button"),
];
const queueRows = (): string[] =>
  [...root.querySelectorAll(".ui-structure-queue li")].map((row) => row.textContent);

describe("structure lines", () => {
  it("names the structure and its health", () => {
    expect(structureLines(view)).toEqual(["Barracks", "Health 120 / 300"]);
  });
});

describe("structure panel", () => {
  it("is hidden until a structure is selected", () => {
    expect(section()?.hidden).toBe(true);
  });

  it("shows the lines and the refund on the sell button", () => {
    panel.update(view);
    expect(section()?.hidden).toBe(false);
    expect(section()?.textContent).toContain("Barracks");
    expect(sellButton()?.textContent).toBe("Sell: +75 glint");
  });

  it("calls back when the sell button is clicked", () => {
    panel.update(view);
    sellButton()?.click();
    expect(actions.onSell).toHaveBeenCalledOnce();
  });

  it("hides again when the selection is gone", () => {
    panel.update(view);
    panel.update(undefined);
    expect(section()?.hidden).toBe(true);
  });

  it("shows a disabled button with the reason when the sale is blocked", () => {
    panel.update({ ...view, sellBlocked: "Keep at least one structure" });
    expect(sellButton()?.disabled).toBe(true);
    expect(sellButton()?.textContent).toBe("Keep at least one structure");
    panel.update(view);
    expect(sellButton()?.disabled).toBe(false);
    expect(sellButton()?.textContent).toBe("Sell: +75 glint");
  });

  it("stops answering clicks once disposed", () => {
    panel.update(view);
    const kept = sellButton();
    panel.dispose();
    kept?.click();
    expect(actions.onSell).not.toHaveBeenCalled();
  });

  it("follows a changed refund", () => {
    panel.update(view);
    panel.update({ ...view, refund: 10 });
    expect(sellButton()?.textContent).toBe("Sell: +10 glint");
  });
});

describe("the unit list of a producer", () => {
  it("lists what the producer trains with cost and queued progress", () => {
    panel.update({ ...view, units: [trooper, medic] });
    expect(unitList()?.hidden).toBe(false);
    expect(unitButtons().map((b) => b.textContent)).toEqual(["Trooper (100)", "Medic (150)x1 50%"]);
  });

  it("shows no list for a structure that trains nothing", () => {
    panel.update({ ...view, units: [trooper] });
    panel.update(view);
    expect(unitList()?.hidden).toBe(true);
  });

  it("queues the clicked unit and reports a shift click", () => {
    panel.update({ ...view, units: [trooper, medic] });
    unitButtons()[0].click();
    unitButtons()[1].dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    expect(actions.onQueue.mock.calls).toEqual([
      ["trooper", false],
      ["medic", true],
    ]);
  });

  it("disables an unavailable unit and names the reason", () => {
    panel.update({ ...view, units: [{ ...trooper, reason: "Not enough glint" }] });
    expect(unitButtons()[0].disabled).toBe(true);
    expect(unitButtons()[0].textContent).toContain("Not enough glint");
    unitButtons()[0].click();
    expect(actions.onQueue).not.toHaveBeenCalled();
  });

  it("focuses the first available unit, then the next", () => {
    panel.update({
      ...view,
      units: [{ ...trooper, reason: "Queue full" }, medic, { ...trooper, id: "guard" }],
    });
    panel.focusUnits();
    expect(document.activeElement).toBe(unitButtons()[1]);
    panel.focusUnits();
    expect(document.activeElement).toBe(unitButtons()[2]);
  });
});

describe("the queue of a producer", () => {
  const queue = [
    { id: 4, label: "Trooper 40%", cancelLabel: "Cancel Trooper" },
    { id: 9, label: "Medic ready", cancelLabel: "Cancel Medic" },
  ];

  it("lists each queued item with its own cancel button", () => {
    panel.update({ ...view, queue });
    expect(queueRows()).toEqual(["Trooper 40%x", "Medic readyx"]);
    expect(cancelButtons().map((b) => b.getAttribute("aria-label"))).toEqual([
      "Cancel Trooper",
      "Cancel Medic",
    ]);
  });

  it("cancels the item whose button was clicked", () => {
    panel.update({ ...view, queue });
    cancelButtons()[1].click();
    expect(actions.onCancel).toHaveBeenCalledExactlyOnceWith(9);
  });

  it("drops rows that left the queue and hides an empty queue", () => {
    panel.update({ ...view, queue });
    panel.update({ ...view, queue: [queue[0]] });
    expect(queueRows()).toEqual(["Trooper 40%x"]);
    panel.update(view);
    expect(queueList()?.hidden).toBe(true);
  });
});

describe("the order of the panel", () => {
  const classes = (parent: Element | null | undefined): string[] =>
    [...(parent?.children ?? [])].map((child) => child.className.split(" ")[0]);
  const scroller = (): Element | null => root.querySelector(".ui-structure-scroll");

  it("keeps the controls above a scroll area that holds the list and the queue", () => {
    const queued = [{ id: 1, label: "Trooper 10%", cancelLabel: "Cancel Trooper" }];
    panel.update({ ...view, canRally: true, units: [trooper], queue: [] });
    const before = classes(section());
    panel.update({ ...view, canRally: true, units: [trooper], queue: queued });
    expect(classes(section())).toEqual(before);
    expect(before).toEqual([
      "ui-structure-lines",
      "ui-button",
      "ui-button",
      "ui-button",
      "ui-structure-scroll",
    ]);
    expect(section()?.children[1].classList).toContain("ui-structure-rally-clear");
    expect(section()?.children[2].classList).toContain("ui-structure-repair");
    expect(section()?.children[3].classList).toContain("ui-structure-sell");
    expect(classes(scroller())).toEqual(["ui-structure-units", "ui-structure-queue"]);
  });

  it("removes the unit list from the page when disposed", () => {
    panel.update({ ...view, units: [trooper] });
    panel.dispose();
    expect(root.querySelector(".ui-production")).toBeNull();
    expect(section()).toBeNull();
  });
});

describe("the slot the panel asks for", () => {
  const asked = (name: string): string => root.style.getPropertyValue(name);

  it("asks for room for every unit button and the full queue of a producer", () => {
    panel.update({ ...view, units: [trooper, medic], queueLimit: 5 });
    expect(asked("--slot-units")).toBe("2");
    expect(asked("--slot-queue")).toBe("5");
  });

  it("keeps the request while the queue grows and shrinks", () => {
    panel.update({ ...view, units: [trooper], queueLimit: 5 });
    const queue = [{ id: 1, label: "Trooper 10%", cancelLabel: "Cancel Trooper" }];
    panel.update({ ...view, units: [trooper], queue, queueLimit: 5 });
    expect([asked("--slot-units"), asked("--slot-queue")]).toEqual(["1", "5"]);
  });

  it("asks for no queue room when the structure trains nothing and drops the request when closed", () => {
    panel.update({ ...view, units: [] });
    expect([asked("--slot-units"), asked("--slot-queue")]).toEqual(["0", "0"]);
    panel.update(undefined);
    expect(asked("--slot-units")).toBe("");
  });

  it("keeps the room while the pointer is still over the closed panel, then lets go", () => {
    panel.update({ ...view, units: [trooper], queueLimit: 5 });
    section()?.dispatchEvent(new Event("pointerenter"));
    panel.update(undefined);
    expect(root.hasAttribute("data-hold")).toBe(true);
    expect(asked("--slot-units")).toBe("1");
    panel.update(undefined);
    expect(root.hasAttribute("data-hold")).toBe(true);
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 9, clientY: 9 }));
    expect(root.hasAttribute("data-hold")).toBe(false);
    expect(asked("--slot-units")).toBe("");
  });

  it("lets go at once when the pointer was not over the panel", () => {
    panel.update({ ...view, units: [trooper], queueLimit: 5 });
    panel.update(undefined);
    expect(root.hasAttribute("data-hold")).toBe(false);
    expect(asked("--slot-units")).toBe("");
  });

  it("ends the hold when a structure is selected again", () => {
    panel.update({ ...view, units: [trooper], queueLimit: 5 });
    section()?.dispatchEvent(new Event("pointerenter"));
    panel.update(undefined);
    panel.update({ ...view, units: [trooper, medic], queueLimit: 5 });
    expect(root.hasAttribute("data-hold")).toBe(false);
    expect(asked("--slot-units")).toBe("2");
  });
});

describe("the scroll cue and the slot request", () => {
  const scroller = (): HTMLElement => {
    const node = root.querySelector<HTMLElement>(".ui-structure-scroll");
    if (!node) throw new Error("no scroll area");
    return node;
  };
  const overflow = (node: HTMLElement): void => {
    Object.defineProperty(node, "scrollHeight", { configurable: true, value: 200 });
    Object.defineProperty(node, "clientHeight", { configurable: true, value: 100 });
  };

  it("shows the more-below cue when an update leaves the list overflowing", () => {
    panel.update({ ...view, units: [trooper] });
    overflow(scroller());
    panel.update({ ...view, units: [trooper, medic] });
    expect(scroller().hasAttribute("data-more-below")).toBe(true);
  });

  it("stops following the scroll area once disposed", () => {
    panel.update({ ...view, units: [trooper] });
    const area = scroller();
    panel.dispose();
    overflow(area);
    area.dispatchEvent(new Event("scroll"));
    expect(area.hasAttribute("data-more-below")).toBe(false);
  });

  it("drops the slot request and an unfinished hold when disposed", () => {
    panel.update({ ...view, units: [trooper], queueLimit: 5 });
    section()?.dispatchEvent(new Event("pointerenter"));
    panel.update(undefined);
    panel.dispose();
    expect(root.hasAttribute("data-hold")).toBe(false);
    expect(root.style.getPropertyValue("--slot-units")).toBe("");
  });
});
