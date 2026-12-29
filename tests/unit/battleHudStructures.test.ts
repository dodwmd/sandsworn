// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { mountBattleHud } from "../../src/game/battleHud";
import type { HudQueueEntry, HudRecord, SnapshotMessage } from "../../src/game/protocol";
import { SimClient } from "../../src/game/simClient";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { PlacementMode } from "../../src/ui/placement";
import { selectionPorts } from "./support/selectionPorts";
import { transportFactory } from "./support/fakeWorkerTransport";
import { requireFaction } from "./support/shippedData";
import { EMPTY_HUD, snapshotOfRows } from "./support/snapshotFixtures";
import { tileArea } from "./support/tileArea";

const open = tileArea(9, 9, () => true);
const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const faction = requireFaction(data, "meridian");
const STRUCTURE_PRODUCER = 4294967295;
const yard = {
  id: 10,
  x: 4,
  y: 4,
  owner: 0,
  kind: EntityKind.structure,
  def: defs.structure("yard")?.index ?? -1,
};

function queueEntry(id: string, itemId: number, progress: number, ready: boolean): HudQueueEntry {
  const def = defs.structure(id)?.index ?? -1;
  return { id: itemId, producer: STRUCTURE_PRODUCER, kind: "structure", def, progress, ready };
}

function setup(): {
  root: HTMLElement;
  submit: ReturnType<typeof vi.fn>;
  placement: PlacementMode;
  stop: () => void;
  deliver: (hud?: Partial<HudRecord>, overrides?: Partial<SnapshotMessage>) => void;
} {
  const transport = transportFactory().create();
  const client = new SimClient(transport);
  const root = document.createElement("div");
  const submit = vi.fn();
  const placement = new PlacementMode(0);
  const stop = mountBattleHud(root, client, {
    defs,
    faction,
    queueLimit: 5,
    slabCost: 20,
    submit,
    placement,
    ...selectionPorts(),
  });
  const deliver = (
    hud: Partial<HudRecord> = {},
    overrides: Partial<SnapshotMessage> = {},
  ): void => {
    const record: HudRecord = { ...EMPTY_HUD, supplies: 1000, ...hud };
    transport.deliver({ ...snapshotOfRows(1, [yard]), hud: record, ...overrides });
  };
  return { root, submit, placement, stop, deliver };
}

let stopAll: (() => void) | undefined;
afterEach(() => {
  stopAll?.();
  stopAll = undefined;
});

const structureButton = (root: HTMLElement, name: string): HTMLButtonElement | undefined =>
  [...root.querySelectorAll<HTMLButtonElement>(".ui-structures button")].find((b) =>
    b.textContent.startsWith(name),
  );

describe("battle hud structure menu", () => {
  it("mounts a structures panel beside the unit panel in the shared column", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    const column = root.querySelector(".ui-side");
    expect(column?.querySelector(".ui-structures")?.getAttribute("aria-label")).toBe("Structures");
    expect(column?.querySelector(".ui-production")).not.toBeNull();
  });

  it("queues a structure with the exact command when its button is clicked", () => {
    const { root, submit, placement, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    structureButton(root, "Power Plant")?.click();
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "queueStructure", player: 0, structureId: "power" },
    ]);
    expect(placement.state.kind).toBe("idle");
  });

  it("ignores the second click of a double click", () => {
    const { root, submit, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    const power = structureButton(root, "Power Plant");
    power?.dispatchEvent(new MouseEvent("click", { detail: 1, bubbles: true }));
    power?.dispatchEvent(new MouseEvent("click", { detail: 2, bubbles: true }));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("never queues from a click that is already the second of a double click", () => {
    const { root, submit, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    structureButton(root, "Power Plant")?.dispatchEvent(
      new MouseEvent("click", { detail: 2, bubbles: true }),
    );
    expect(submit).not.toHaveBeenCalled();
  });

  it("keeps blocking when another player's command was rejected", () => {
    const { root, submit, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    structureButton(root, "Power Plant")?.click();
    deliver({}, { events: [{ type: "commandRejected", reason: "queueFull", player: 1 }] });
    structureButton(root, "Power Plant")?.click();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("queues once for a rapid second click before any snapshot arrives", () => {
    const { root, submit, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    structureButton(root, "Power Plant")?.click();
    structureButton(root, "Power Plant")?.click();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("still queues a second copy once the first shows in the queue", () => {
    const { root, submit, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    structureButton(root, "Power Plant")?.click();
    deliver({ queue: [queueEntry("power", 3, 0.2, false)] });
    const power = structureButton(root, "Power Plant");
    expect(power?.disabled).toBe(false);
    expect(power?.textContent).toContain("x1");
    power?.click();
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it("lets the player click again after the sim rejected the first click", () => {
    const { root, submit, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    structureButton(root, "Power Plant")?.click();
    deliver({}, { events: [{ type: "commandRejected", reason: "queueFull", player: 0 }] });
    structureButton(root, "Power Plant")?.click();
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it("keeps blocking until a snapshot changes the structure queue", () => {
    const { root, submit, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    structureButton(root, "Power Plant")?.click();
    deliver();
    structureButton(root, "Power Plant")?.click();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("keeps a finished structure enabled and only places it", () => {
    const { root, submit, stop, deliver } = setup();
    stopAll = stop;
    deliver({ queue: [queueEntry("power", 3, 1, true)] });
    const power = structureButton(root, "Power Plant");
    expect(power?.disabled).toBe(false);
    expect(power?.textContent).toContain("Ready: click to place");
    power?.click();
    power?.click();
    expect(submit).not.toHaveBeenCalled();
  });

  it("disables a structure whose prerequisite is missing and shows why", () => {
    const { root, submit, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    const refinery = structureButton(root, "Refinery");
    expect(refinery?.disabled).toBe(true);
    expect(refinery?.textContent).toContain("Needs Power Plant");
    refinery?.click();
    expect(submit).not.toHaveBeenCalled();
  });

  it("disables a structure the glint cannot cover", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver({ supplies: 100 });
    expect(structureButton(root, "Power Plant")?.textContent).toContain("Not enough glint");
  });

  it("enters placement with the structure's footprint when a finished one is clicked", () => {
    const { root, submit, placement, stop, deliver } = setup();
    stopAll = stop;
    deliver({ queue: [queueEntry("power", 3, 1, true)] });
    structureButton(root, "Power Plant")?.click();
    expect(submit).not.toHaveBeenCalled();
    expect(placement.state).toEqual({ kind: "placingStructure", structureId: "power" });
    placement.hover(2, 2, open);
    expect(placement.ghost).toHaveLength(4);
  });

  it("leaves placement when the finished structure disappears from the queue", () => {
    const { root, placement, stop, deliver } = setup();
    stopAll = stop;
    deliver({ queue: [queueEntry("power", 3, 1, true)] });
    structureButton(root, "Power Plant")?.click();
    expect(placement.state.kind).toBe("placingStructure");
    deliver({ queue: [] });
    expect(placement.state.kind).toBe("idle");
  });

  it("keeps placing while the finished structure is still queued", () => {
    const { root, placement, stop, deliver } = setup();
    stopAll = stop;
    deliver({ queue: [queueEntry("power", 3, 1, true)] });
    structureButton(root, "Power Plant")?.click();
    deliver({ queue: [queueEntry("power", 3, 1, true)] });
    expect(placement.state.kind).toBe("placingStructure");
  });

  it("re-enters placement when the sim rejects the tile and the item stays ready", () => {
    const { root, placement, stop, deliver } = setup();
    stopAll = stop;
    const queue = [queueEntry("power", 3, 1, true)];
    deliver({ queue });
    structureButton(root, "Power Plant")?.click();
    placement.hover(2, 2, open);
    placement.confirm(open);
    expect(placement.state.kind).toBe("idle");
    deliver({ queue }, { events: [{ type: "commandRejected", reason: "invalidTile", player: 0 }] });
    expect(root.querySelector<HTMLElement>(".ui-hud-notice")?.textContent).toBe("Invalid tile");
    expect(structureButton(root, "Power Plant")?.textContent).toContain("Ready");
    expect(placement.state).toEqual({ kind: "placingStructure", structureId: "power" });
  });

  it("re-enters placement and explains a placement that would shut the refinery in", () => {
    const { root, placement, stop, deliver } = setup();
    stopAll = stop;
    const queue = [queueEntry("power", 3, 1, true)];
    deliver({ queue });
    structureButton(root, "Power Plant")?.click();
    placement.hover(2, 2, open);
    placement.confirm(open);
    const refused = {
      events: [{ type: "commandRejected", reason: "blocksRefineryDock", player: 0 }],
    };
    deliver({ queue }, refused);
    expect(root.querySelector<HTMLElement>(".ui-hud-notice")?.textContent).toBe(
      "Leave the refinery a way out for harvesters",
    );
    expect(placement.state).toEqual({ kind: "placingStructure", structureId: "power" });
  });

  it("does not re-enter placement after the player cancelled", () => {
    const { root, placement, stop, deliver } = setup();
    stopAll = stop;
    const queue = [queueEntry("power", 3, 1, true)];
    deliver({ queue });
    structureButton(root, "Power Plant")?.click();
    placement.cancel();
    deliver({ queue }, { events: [{ type: "commandRejected", reason: "invalidTile", player: 0 }] });
    expect(placement.state.kind).toBe("idle");
  });

  it("shows a rejected placement through the shared notice", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver({}, { events: [{ type: "commandRejected", reason: "invalidTile", player: 0 }] });
    expect(root.querySelector<HTMLElement>(".ui-hud-notice")?.textContent).toBe("Invalid tile");
  });

  it("lists the concrete slab last with its cost", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    const buttons = [...root.querySelectorAll(".ui-structures button")];
    expect(buttons.at(-1)?.textContent).toContain("Concrete Slab (20)");
  });

  it("enters slab placement without queueing anything when the slab is clicked", () => {
    const { root, submit, placement, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    structureButton(root, "Concrete Slab")?.click();
    expect(submit).not.toHaveBeenCalled();
    expect(placement.state).toEqual({ kind: "placingSlab" });
  });

  it("disables the slab and shows why when the glint cannot cover it", () => {
    const { root, placement, stop, deliver } = setup();
    stopAll = stop;
    deliver({ supplies: 19 });
    const slab = structureButton(root, "Concrete Slab");
    expect(slab?.disabled).toBe(true);
    expect(slab?.textContent).toContain("Not enough glint");
    slab?.click();
    expect(placement.state.kind).toBe("idle");
  });

  it("leaves slab placement once the glint no longer covers a slab", () => {
    const { root, placement, stop, deliver } = setup();
    stopAll = stop;
    deliver({ supplies: 20 });
    structureButton(root, "Concrete Slab")?.click();
    deliver({ supplies: 20 });
    expect(placement.state.kind).toBe("placingSlab");
    deliver({ supplies: 19 });
    expect(placement.state.kind).toBe("idle");
  });

  it("keeps slab placement through a stroke that runs out of glint, and leaves it once the stroke ends", () => {
    const { root, placement, stop, deliver } = setup();
    stopAll = stop;
    deliver({ supplies: 40 });
    structureButton(root, "Concrete Slab")?.click();
    placement.beginStroke();
    deliver({ supplies: 10 });
    expect(placement.state.kind).toBe("placingSlab");
    placement.endStroke();
    deliver({ supplies: 10 });
    expect(placement.state.kind).toBe("idle");
  });

  it("removes the structures panel on dispose", () => {
    const { root, stop, deliver } = setup();
    deliver();
    stop();
    expect(root.children).toHaveLength(0);
  });
});
