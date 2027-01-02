import { describe, expect, it } from "vitest";
import {
  createEnemyStructureLedger,
  type EnemyStructureLedger,
} from "../../src/game/enemyStructureLedger";
import type { SnapshotMessage } from "../../src/game/protocol";
import { EntityKind } from "../../src/sim/defs";
import { EXPLORED, HIDDEN, VISIBLE } from "../../src/shared/fogState";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const WIDTH = 5;
const HEIGHT = 3;
const BIG_DEF = 9;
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
const footprintOf = (def: number): { w: number; h: number } =>
  def === BIG_DEF ? { w: 2, h: 2 } : { w: 1, h: 1 };
const fogWith = (state: number, at: Record<number, number> = {}): number[] =>
  Array.from({ length: WIDTH * HEIGHT }, (_, tile) => at[tile] ?? state);
const tileOf = (x: number, y: number): number => y * WIDTH + x;
const newLedger = (): EnemyStructureLedger =>
  createEnemyStructureLedger({ mapWidth: WIDTH, footprintOf });

function view(
  rows: Row[],
  vis: number[] = [],
  events: SnapshotMessage["events"] = [],
): SnapshotMessage {
  return { ...snapshotOfRows(1, rows), vis: Uint8Array.from(vis), events };
}

const destroyed = (
  id: number,
  owner: number,
  x: number,
  y: number,
): SnapshotMessage["events"][number] => ({
  type: "structureDestroyed",
  id,
  owner,
  x,
  y,
  w: 1,
  h: 1,
});

describe("enemy structure ledger counts", () => {
  it("counts enemy structures in sight and ignores own, neutral and units", () => {
    const rows = [
      structure(1, FOE, 0.5, 0.5),
      structure(2, FOE, 2.5, 0.5),
      structure(3, ME, 1.5, 1.5),
      structure(4, NEUTRAL, 3.5, 1.5),
      { id: 5, owner: FOE, x: 0, y: 3, kind: EntityKind.unit },
    ];
    expect(newLedger().observe(view(rows))).toMatchObject({ enemy: 2, own: 1 });
  });

  it("does not count a structure twice across snapshots", () => {
    const ledger = newLedger();
    const rows = [structure(1, FOE, 0.5, 0.5)];
    ledger.observe(view(rows));
    expect(ledger.observe(view(rows)).enemy).toBe(1);
  });

  it("never reports a structure it has not seen", () => {
    expect(newLedger().observe(view([], fogWith(HIDDEN)))).toEqual({
      enemy: 0,
      own: 0,
      everSeen: false,
      ownPeak: 0,
    });
  });

  it("remembers that enemy structures were seen once all known ones are gone", () => {
    const ledger = newLedger();
    ledger.observe(view([structure(1, FOE, 3.5, 1.5)], fogWith(VISIBLE)));
    const after = ledger.observe(view([], fogWith(VISIBLE)));
    expect(after).toMatchObject({ enemy: 0, everSeen: true });
  });

  it("tracks the most structures the player has owned", () => {
    const ledger = newLedger();
    ledger.observe(view([structure(1, ME, 0, 0), structure(2, ME, 1, 0)]));
    expect(ledger.observe(view([structure(1, ME, 0, 0)]))).toMatchObject({ own: 1, ownPeak: 2 });
  });
});

describe("enemy structure ledger memory and fog", () => {
  const seenAt = (ledger: EnemyStructureLedger, x = 3.5, y = 1.5, def = 0): void => {
    const row = { ...structure(1, FOE, x, y), def };
    ledger.observe(view([row], fogWith(VISIBLE)));
  };

  it("keeps a structure last seen while its own tile is dark in an otherwise lit map", () => {
    const ledger = newLedger();
    seenAt(ledger);
    const vis = fogWith(VISIBLE, { [tileOf(3, 1)]: EXPLORED });
    expect(ledger.observe(view([], vis)).enemy).toBe(1);
  });

  it("forgets a structure when only its tile is lit and nothing is there", () => {
    const ledger = newLedger();
    seenAt(ledger);
    const vis = fogWith(HIDDEN, { [tileOf(3, 1)]: VISIBLE });
    expect(ledger.observe(view([], vis)).enemy).toBe(0);
  });

  it("forgets a large structure when any one footprint tile is lit and it is absent", () => {
    const ledger = newLedger();
    seenAt(ledger, 1.5, 1.5, BIG_DEF);
    const vis = fogWith(HIDDEN, { [tileOf(2, 2)]: VISIBLE });
    expect(ledger.observe(view([], vis)).enemy).toBe(0);
  });

  it("keeps a large structure while no footprint tile is lit", () => {
    const ledger = newLedger();
    seenAt(ledger, 1.5, 1.5, BIG_DEF);
    const vis = fogWith(VISIBLE, {
      [tileOf(1, 1)]: HIDDEN,
      [tileOf(2, 1)]: HIDDEN,
      [tileOf(1, 2)]: HIDDEN,
      [tileOf(2, 2)]: HIDDEN,
    });
    expect(ledger.observe(view([], vis)).enemy).toBe(1);
  });

  it("treats a snapshot without fog data as all in sight", () => {
    const ledger = newLedger();
    seenAt(ledger);
    expect(ledger.observe(view([])).enemy).toBe(0);
  });
});

describe("enemy structure ledger destroyed events", () => {
  const dark = fogWith(EXPLORED);
  const rememberedPair = (): EnemyStructureLedger => {
    const ledger = newLedger();
    ledger.observe(view([structure(3, FOE, 3.5, 1.5), structure(4, FOE, 0.5, 0.5)], dark));
    return ledger;
  };

  it("forgets an enemy structure reported destroyed at its anchor even out of sight", () => {
    const ledger = rememberedPair();
    expect(ledger.observe(view([], dark, [destroyed(3, FOE, 3, 1)])).enemy).toBe(1);
  });

  it("ignores the player's own destroyed structure that reuses a remembered enemy id", () => {
    const ledger = rememberedPair();
    expect(ledger.observe(view([], dark, [destroyed(3, ME, 0, 2)])).enemy).toBe(2);
  });

  it("keeps an enemy structure when the player's own structure died on the same anchor", () => {
    const ledger = rememberedPair();
    expect(ledger.observe(view([], dark, [destroyed(3, ME, 3, 1)])).enemy).toBe(2);
  });

  it("does not let an own structure holding a remembered id keep a gone enemy alive", () => {
    const ledger = newLedger();
    ledger.observe(view([structure(3, FOE, 3.5, 1.5)], dark));
    const lit = fogWith(VISIBLE);
    expect(ledger.observe(view([structure(3, ME, 0.5, 2.5)], lit)).enemy).toBe(0);
  });

  it("counts two enemy structures that reuse one id at different places", () => {
    const ledger = rememberedPair();
    const reused = view([structure(3, FOE, 2.5, 2.5)], dark);
    expect(ledger.observe(reused).enemy).toBe(3);
  });
});
