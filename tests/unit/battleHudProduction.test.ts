// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { press } from "../ui/support/pointerFixture";
import {
  BARRACKS_ID,
  data,
  defs,
  FACTORY_ID,
  REFINERY_ID,
  rows,
  structure,
  ENEMY_BARRACKS_ID,
  setup,
  unitEntry,
} from "./support/producerHudRig";
import { EMPTY_HUD, snapshotOfRows } from "./support/snapshotFixtures";

let stopAll: (() => void) | undefined;
afterEach(() => {
  stopAll?.();
  stopAll = undefined;
  document.body.replaceChildren();
});

const trainButton = (root: HTMLElement, name: string): HTMLButtonElement | undefined =>
  [...root.querySelectorAll<HTMLButtonElement>(".ui-structure-units button")].find((b) =>
    b.textContent.startsWith(name),
  );
const trainNames = (root: HTMLElement): string[] =>
  [...root.querySelectorAll(".ui-structure-units button")].map((b) => b.textContent);
const shiftClick = (button: HTMLButtonElement | undefined): void => {
  button?.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
};
const infantryName = data.units.get("infantry")?.name ?? "";

describe("battle hud unit production lives on the selected producer", () => {
  it("mounts no global unit list", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    expect(root.querySelector('[aria-label="Unit production"]')).toBeNull();
  });

  it("lists exactly what the selected barracks trains", () => {
    const { root, selection, stop, deliver } = setup();
    stopAll = stop;
    selection.setStructure(BARRACKS_ID);
    deliver();
    expect(trainNames(root)).toEqual([`${infantryName} (100)`]);
  });

  it("lists the factory's units from the data", () => {
    const { root, selection, stop, deliver } = setup();
    stopAll = stop;
    selection.setStructure(FACTORY_ID);
    deliver();
    const produces = defs.structure("factory")?.def.produces ?? [];
    expect(trainNames(root)).toHaveLength(produces.length);
    expect(trainButton(root, "Medium Tank")).toBeDefined();
  });

  it("shows no list and no panel units for a structure that trains nothing", () => {
    const { root, selection, stop, deliver } = setup();
    stopAll = stop;
    selection.setStructure(REFINERY_ID);
    deliver();
    expect(root.querySelector<HTMLElement>(".ui-structure")?.hidden).toBe(false);
    expect(root.querySelector<HTMLElement>(".ui-structure-units")?.hidden).toBe(true);
  });

  it("never shows a panel for an enemy producer", () => {
    const { root, selection, stop, deliver } = setup();
    stopAll = stop;
    selection.setStructure(ENEMY_BARRACKS_ID);
    deliver();
    expect(root.querySelector<HTMLElement>(".ui-structure")?.hidden).toBe(true);
  });

  it("queues one unit on the selected producer with the exact command", () => {
    const { root, submit, selection, stop, deliver } = setup();
    stopAll = stop;
    selection.setStructure(BARRACKS_ID);
    deliver();
    trainButton(root, infantryName)?.click();
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "queueUnit", player: 0, producerId: BARRACKS_ID, unitId: "infantry" },
    ]);
  });

  it("queues on the producer that is selected, not on another of the same kind", () => {
    const { root, submit, selection, stop, deliver } = setup();
    stopAll = stop;
    const second = structure(20, "barracks");
    deliver({ entities: snapshotOfRows(1, [...rows, second]).entities });
    selection.setStructure(20);
    trainButton(root, infantryName)?.click();
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "queueUnit", player: 0, producerId: 20, unitId: "infantry" },
    ]);
  });

  it("fills the queue with a shift click, up to the queue limit", () => {
    const { root, submit, selection, stop, deliver } = setup();
    stopAll = stop;
    selection.setStructure(BARRACKS_ID);
    deliver();
    shiftClick(trainButton(root, infantryName));
    expect(submit).toHaveBeenCalledOnce();
    expect(submit.mock.calls[0][0]).toHaveLength(5);
  });

  it("disables a unit that cannot be afforded, with the reason, and sends nothing", () => {
    const { root, submit, selection, stop, deliver } = setup();
    stopAll = stop;
    selection.setStructure(BARRACKS_ID);
    deliver({ hud: { ...EMPTY_HUD, supplies: 50 } });
    const button = trainButton(root, infantryName);
    expect(button?.disabled).toBe(true);
    expect(button?.textContent).toContain("Not enough glint");
    button?.click();
    expect(submit).not.toHaveBeenCalled();
  });

  it("sends nothing when a click arrives for a unit the glint no longer covers", () => {
    const { root, submit, selection, stop, deliver } = setup();
    stopAll = stop;
    selection.setStructure(BARRACKS_ID);
    deliver({ hud: { ...EMPTY_HUD, supplies: 50 } });
    const button = trainButton(root, infantryName);
    if (button) button.disabled = false;
    button?.click();
    expect(submit).not.toHaveBeenCalled();
  });

  it("shows this producer's queue with progress and cancels the clicked item", () => {
    const { root, submit, selection, stop, deliver } = setup();
    stopAll = stop;
    selection.setStructure(BARRACKS_ID);
    const queue = [unitEntry("infantry", 7, 0.5), unitEntry("infantry", 8, 0)];
    deliver({ hud: { ...EMPTY_HUD, supplies: 1000, queue } });
    expect(trainButton(root, infantryName)?.textContent).toContain("x2 50%");
    const rowsText = [...root.querySelectorAll(".ui-structure-queue li")].map(
      (li) => li.textContent,
    );
    expect(rowsText).toEqual([`${infantryName} 50%x`, `${infantryName} 0%x`]);
    root.querySelectorAll<HTMLButtonElement>(".ui-structure-queue button")[1].click();
    expect(submit).toHaveBeenCalledExactlyOnceWith([{ type: "cancelQueue", player: 0, itemId: 8 }]);
  });

  it("keeps the selected producer's items out of the Battle status queue, others stay", () => {
    const { root, selection, stop, deliver } = setup();
    stopAll = stop;
    const other = { ...unitEntry("medium-tank", 9), producer: FACTORY_ID };
    const queue = [unitEntry("infantry", 7), other];
    deliver({ hud: { ...EMPTY_HUD, supplies: 1000, queue } });
    const statusRows = (): number => root.querySelectorAll(".ui-hud-queue li").length;
    expect(statusRows()).toBe(2);
    selection.setStructure(BARRACKS_ID);
    expect(statusRows()).toBe(1);
    selection.set([]);
    expect(statusRows()).toBe(2);
  });

  it("places the producer panel below the Battle status so the status stays on top", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    const order = [...(root.querySelector(".ui-side")?.children ?? [])].map(
      (node) => node.className,
    );
    const status = order.findIndex((name) => name.includes("ui-hud"));
    const panel = order.findIndex(
      (name) => name.includes("ui-structure") && !name.includes("ui-structures"),
    );
    expect(status).toBeGreaterThanOrEqual(0);
    expect(panel).toBeGreaterThan(status);
  });

  it("marks a full producer queue as full for that producer only", () => {
    const { root, selection, stop, deliver } = setup();
    stopAll = stop;
    selection.setStructure(BARRACKS_ID);
    const queue = Array.from({ length: 5 }, (_, n) => unitEntry("infantry", n + 1));
    deliver({ hud: { ...EMPTY_HUD, supplies: 1000, queue } });
    expect(trainButton(root, infantryName)?.textContent).toContain("Queue full");
    selection.setStructure(FACTORY_ID);
    expect(trainButton(root, "Medium Tank")?.disabled).toBe(false);
  });

  it("focuses the unit list with U while a producer is selected", () => {
    const { root, selection, stop, deliver } = setup();
    stopAll = stop;
    selection.setStructure(BARRACKS_ID);
    deliver();
    press("KeyU");
    expect(document.activeElement).toBe(trainButton(root, infantryName));
  });

  it("does nothing on U without a producer and keeps B on the build list", () => {
    const { root, selection, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    press("KeyU");
    expect(document.activeElement).toBe(document.body);
    selection.setStructure(BARRACKS_ID);
    press("KeyB");
    expect(root.querySelector(".ui-structures")?.contains(document.activeElement)).toBe(true);
  });

  it("shows a short message when the sim rejects a command", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver({ events: [{ type: "commandRejected", reason: "queueFull", player: 0 }] });
    expect(root.querySelector<HTMLElement>(".ui-hud-notice")?.textContent).toBe("Queue is full");
  });

  it("lays the status panel and the structures menu out in one shared column", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    const column = root.querySelector(".ui-side");
    expect(column?.querySelector(".ui-hud")).not.toBeNull();
    expect(column?.querySelector(".ui-structures")).not.toBeNull();
  });

  it("removes everything and stops listening on dispose", () => {
    const { root, stop, deliver } = setup();
    deliver();
    stop();
    expect(root.children).toHaveLength(0);
    deliver();
    expect(root.children).toHaveLength(0);
  });
});
