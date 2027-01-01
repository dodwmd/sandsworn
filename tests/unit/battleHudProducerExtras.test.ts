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

  it("keeps the status and the Structures list in a top region and the panels in a bottom slot", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    const column = root.querySelector(".ui-side");
    const regions = [...(column?.children ?? [])].map((node) => node.className);
    expect(regions).toEqual(["ui-side-top", "ui-side-slot"]);
    const top = (selector: string): Element | null =>
      root.querySelector(`.ui-side-top > ${selector}`);
    const slot = (selector: string): Element | null =>
      root.querySelector(`.ui-side-slot > ${selector}`);
    expect(top(".ui-hud")).not.toBeNull();
    expect(top(".ui-structures")).not.toBeNull();
    expect(slot(".ui-structure")).not.toBeNull();
    expect(slot(".ui-selection:not(.ui-structure)")).not.toBeNull();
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
