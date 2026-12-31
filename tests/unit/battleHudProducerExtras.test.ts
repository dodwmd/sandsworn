// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { press } from "../ui/support/pointerFixture";
import { BARRACKS_ID, data, REFINERY_ID, setup, unitEntry } from "./support/producerHudRig";
import { EMPTY_HUD } from "./support/snapshotFixtures";

let stopAll: (() => void) | undefined;
afterEach(() => {
  stopAll?.();
  stopAll = undefined;
  document.body.replaceChildren();
});

const infantryName = data.units.get("infantry")?.name ?? "";
const trainButton = (root: HTMLElement, name: string): HTMLButtonElement | undefined =>
  [...root.querySelectorAll<HTMLButtonElement>(".ui-structure-units button")].find((b) =>
    b.textContent.startsWith(name),
  );

describe("battle hud producer panel placement, help and hint", () => {
  it("cancels a queued item from the Battle status list", () => {
    const { root, submit, stop, deliver } = setup();
    stopAll = stop;
    const queue = [unitEntry("infantry", 7, 0.5)];
    deliver({ hud: { ...EMPTY_HUD, supplies: 1000, queue } });
    root.querySelector<HTMLButtonElement>(".ui-hud .ui-hud-cancel")?.click();
    expect(submit).toHaveBeenCalledExactlyOnceWith([{ type: "cancelQueue", player: 0, itemId: 7 }]);
  });

  it("places the producer panel after the Structures list so the list never moves", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    const order = [...(root.querySelector(".ui-side")?.children ?? [])].map(
      (node) => node.className,
    );
    const list = order.findIndex((name) => name.includes("ui-structures"));
    const panel = order.findIndex(
      (name) => name.includes("ui-structure") && !name.includes("ui-structures"),
    );
    expect(list).toBeGreaterThanOrEqual(0);
    expect(panel).toBeGreaterThan(list);
  });

  it("does nothing on U while the help dialog is open", () => {
    const { root, selection, stop, deliver } = setup();
    stopAll = stop;
    selection.setStructure(BARRACKS_ID);
    deliver();
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    root.append(dialog);
    press("KeyU");
    expect(document.activeElement).toBe(document.body);
    dialog.hidden = true;
    press("KeyU");
    expect(document.activeElement).toBe(trainButton(root, infantryName));
  });

  it("tells a new player to select the Barracks until a producer has been selected", () => {
    const { root, selection, stop, deliver } = setup();
    stopAll = stop;
    const hint = (): HTMLElement | null => root.querySelector(".ui-hud-hint");
    deliver();
    expect(hint()?.textContent).toBe("Select your Barracks to train units");
    selection.setStructure(BARRACKS_ID);
    deliver();
    expect(hint()?.hidden).toBe(true);
    selection.set([]);
    deliver();
    expect(hint()?.hidden).toBe(true);
  });

  it("keeps the hint while only a structure that trains nothing has been selected", () => {
    const { root, selection, stop, deliver } = setup();
    stopAll = stop;
    selection.setStructure(REFINERY_ID);
    deliver();
    selection.set([]);
    deliver();
    expect(root.querySelector(".ui-hud-hint")?.textContent).toBe(
      "Select your Barracks to train units",
    );
  });
});
