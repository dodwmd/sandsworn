// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mountObjectiveHud } from "../../src/game/objectiveHud";
import type { SnapshotMessage } from "../../src/game/protocol";
import { EntityKind } from "../../src/sim/defs";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const TEXT = {
  win: "Destroy all enemy structures",
  warnLast: "Keep one structure standing",
  countSeen: "{count} known standing",
  noneSpotted: "none spotted yet",
  noneStanding: "none known standing",
};
const structure = (id: number, owner: number): Row => ({
  id,
  owner,
  x: id,
  y: 0,
  kind: EntityKind.structure,
});

type Listener = (snapshot: SnapshotMessage) => void;

function harness(): { push: (rows: Row[]) => void; stop: () => void; listeners: Listener[] } {
  const listeners: Listener[] = [];
  const source = {
    onSnapshot(listener: Listener) {
      listeners.push(listener);
      return () => {
        listeners.length = 0;
      };
    },
  };
  const stop = mountObjectiveHud(document.body, source, {
    text: TEXT,
    mapWidth: 8,
    footprintOf: () => ({ w: 1, h: 1 }),
  });
  const push = (rows: Row[]): void => {
    for (const listener of listeners) listener(snapshotOfRows(1, rows));
  };
  return { push, stop, listeners };
}

const lines = (): (string | null)[] =>
  [...document.querySelectorAll(".ui-objective")].map((node) => node.textContent);
const warning = (): HTMLElement | null => document.querySelector(".ui-objective-warning");

afterEach(() => {
  document.body.replaceChildren();
});

describe("objective hud", () => {
  it("says none are spotted before any enemy structure is seen", () => {
    const { push } = harness();
    push([structure(1, 0), structure(2, 0)]);
    expect(lines()).toEqual(["Destroy all enemy structures: none spotted yet"]);
  });

  it("shows the live count from level text", () => {
    const { push } = harness();
    push([structure(1, 0), structure(2, 0), structure(3, 1), structure(4, 1), structure(5, 1)]);
    expect(lines()).toEqual(["Destroy all enemy structures: 3 known standing"]);
  });

  it("words zero as cleared, not unspotted, once enemy structures were seen and are gone", () => {
    const { push } = harness();
    push([structure(1, 0), structure(3, 1)]);
    push([structure(1, 0)]);
    expect(lines()).toEqual(["Destroy all enemy structures: none known standing"]);
  });

  it("does not warn while the player has only ever held one structure", () => {
    const { push } = harness();
    push([structure(1, 0)]);
    expect(warning()?.hidden).toBe(true);
  });

  it("warns once the player is down to one structure from two or more", () => {
    const { push } = harness();
    push([structure(1, 0), structure(2, 0)]);
    expect(warning()?.hidden).toBe(true);
    push([structure(1, 0)]);
    expect(warning()?.hidden).toBe(false);
    expect(warning()?.textContent).toBe(TEXT.warnLast);
    push([]);
    expect(warning()?.hidden).toBe(true);
  });

  it("stops listening and removes the line on dispose", () => {
    const { stop, listeners } = harness();
    stop();
    expect(listeners).toHaveLength(0);
    expect(document.querySelector(".ui-objective")).toBeNull();
  });
});
