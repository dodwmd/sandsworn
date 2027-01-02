import { describe, expect, it } from "vitest";
import { createEnemyStructureLedger } from "../../src/game/enemyStructureLedger";
import type { SnapshotMessage } from "../../src/game/protocol";
import { EntityKind } from "../../src/sim/defs";
import { EXPLORED, HIDDEN, VISIBLE } from "../../src/shared/fogState";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const WIDTH = 4;
const ME = 0;
const FOE = 1;
const NEUTRAL = 255;
const structure = (id: number, owner: number, x: number, y: number): Row => ({
  id,
  owner,
  x,
  y,
  kind: EntityKind.structure,
});
const fogOf = (state: number): number[] => new Array<number>(WIDTH * WIDTH).fill(state);

function view(
  rows: Row[],
  vis: number[] = [],
  events: SnapshotMessage["events"] = [],
): SnapshotMessage {
  return { ...snapshotOfRows(1, rows), vis: Uint8Array.from(vis), events };
}

describe("enemy structure ledger", () => {
  it("counts enemy structures in sight and ignores own, neutral and units", () => {
    const ledger = createEnemyStructureLedger(WIDTH);
    const rows = [
      structure(1, FOE, 0.5, 0.5),
      structure(2, FOE, 2.5, 0.5),
      structure(3, ME, 1.5, 1.5),
      structure(4, NEUTRAL, 3.5, 1.5),
      { id: 5, owner: FOE, x: 0, y: 3, kind: EntityKind.unit },
    ];
    expect(ledger.observe(view(rows))).toEqual({ enemy: 2, own: 1 });
  });

  it("keeps a structure last seen while its ground is not in sight", () => {
    const ledger = createEnemyStructureLedger(WIDTH);
    ledger.observe(view([structure(1, FOE, 2.5, 1.5)], fogOf(VISIBLE)));
    for (const fog of [HIDDEN, EXPLORED]) {
      expect(ledger.observe(view([], fogOf(fog))).enemy).toBe(1);
    }
  });

  it("forgets a remembered structure once its ground is in sight and empty", () => {
    const ledger = createEnemyStructureLedger(WIDTH);
    ledger.observe(view([structure(1, FOE, 2.5, 1.5)], fogOf(VISIBLE)));
    expect(ledger.observe(view([], fogOf(VISIBLE))).enemy).toBe(0);
  });

  it("forgets a structure reported destroyed even out of sight", () => {
    const ledger = createEnemyStructureLedger(WIDTH);
    const dark = fogOf(EXPLORED);
    ledger.observe(view([structure(1, FOE, 2.5, 1.5), structure(2, FOE, 0.5, 0.5)], dark));
    const destroyed = [{ type: "structureDestroyed", id: 1 }];
    expect(ledger.observe(view([], dark, destroyed)).enemy).toBe(1);
  });

  it("treats a snapshot without fog data as all in sight", () => {
    const ledger = createEnemyStructureLedger(WIDTH);
    ledger.observe(view([structure(1, FOE, 2.5, 1.5)]));
    expect(ledger.observe(view([])).enemy).toBe(0);
  });

  it("never reports a structure it has not seen", () => {
    const ledger = createEnemyStructureLedger(WIDTH);
    expect(ledger.observe(view([], fogOf(HIDDEN)))).toEqual({ enemy: 0, own: 0 });
  });

  it("does not count a structure twice across snapshots", () => {
    const ledger = createEnemyStructureLedger(WIDTH);
    const rows = [structure(1, FOE, 0.5, 0.5)];
    ledger.observe(view(rows));
    expect(ledger.observe(view(rows)).enemy).toBe(1);
  });
});
